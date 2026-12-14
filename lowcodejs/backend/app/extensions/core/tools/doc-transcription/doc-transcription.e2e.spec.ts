import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { Env } from '#start/env'
import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { stores } from '#tests/stores-fixtures'

import { DOC_TRANSCRIPTION_MAX_FILE_SIZE } from './documents/transcribe/transcribe.use-case'

const URL = '/tools/doc-transcription/config'
const TRANSCRIBE_URL = '/tools/doc-transcription/transcribe'

/**
 * Isolation of the transcriber config between environments.
 *
 * The config keeps `apiUrl`, `apiKey` and the document types, and it was a single
 * row, with a fixed `_id`: one customer's credential held (and showed up) for all
 * the others. The same account switches plane through the `x-workspace` header, which is the
 * real path; what changes from one request to the other is only the environment.
 */
describe('E2E Doc Transcription Config Isolation', () => {
  beforeEach(async () => {
    await stores.users.collection().deleteMany({})
    await stores.workspaceMembers.collection().deleteMany({})
    await stores.workspaces.collection().deleteMany({})
    await TenantScope.runUnfilteredAcrossWorkspaces(async () => {
      await stores.userGroups.collection().deleteMany({})
      await stores.docTranscriptionConfigs.collection().deleteMany({})
    })
  })

  /**
   * A second environment for the same account. `createAuthenticatedUser` returns the
   * suite's shared environment; the isolation needs two, and
   * membership in both — without it the header falls into 403 and the spec would pass for the
   * wrong reason.
   */
  async function joinSecondWorkspace(userId: string): Promise<string> {
    const created = await stores.workspaces.create({
      name: 'Beta',
      slug: 'doc-transcription-beta',
      dataDatabase: `${Env.DB_DATA_DATABASE}_doc_beta`,
      storagePrefix: 'doc-transcription-beta/',
      owner: userId,
    })

    await stores.workspaceMembers.create({
      workspace: created._id,
      user: userId,
      groups: [],
    })

    return created.slug
  }

  /**
   * Config with address, key and the `cnh` type: the minimum for the upload to reach
   * the file validation.
   */
  async function configureCnh(
    cookies: string[],
    workspaceSlug: string,
  ): Promise<void> {
    await supertest(kernel.server)
      .patch(URL)
      .set('Cookie', cookies)
      .set('x-workspace', workspaceSlug)
      .send({
        apiUrl: 'https://transcritor.example',
        apiKey: 'chave',
        documentTypes: [
          {
            id: 'cnh',
            name: 'CNH',
            responseFields: [{ key: 'numero', label: 'Número' }],
          },
        ],
      })
  }

  it('a credential saved in one environment is not returned in the other', async () => {
    const { cookies, user, workspace } = await createAuthenticatedUser()
    const beta = await joinSecondWorkspace(user._id)

    const saved = await supertest(kernel.server)
      .patch(URL)
      .set('Cookie', cookies)
      .set('x-workspace', workspace.slug)
      .send({ apiUrl: 'https://alpha.example', apiKey: 'chave-de-alpha' })

    expect(saved.statusCode).toBe(200)
    // The credential does not come back even to whoever just stored it; what comes back is the
    // indicator that there is one.
    expect(saved.body.apiKey).toBeUndefined()
    expect(saved.body.apiKeyConfigured).toBe(true)

    const fromBeta = await supertest(kernel.server)
      .get(URL)
      .set('Cookie', cookies)
      .set('x-workspace', beta)

    expect(fromBeta.statusCode).toBe(200)
    expect(fromBeta.body.apiKeyConfigured).toBe(false)
    expect(fromBeta.body.apiUrl).toBeNull()
    expect(JSON.stringify(fromBeta.body)).not.toContain('chave-de-alpha')
  })

  it('each environment keeps its own config without overwriting the other one', async () => {
    const { cookies, user, workspace } = await createAuthenticatedUser()
    const beta = await joinSecondWorkspace(user._id)

    await supertest(kernel.server)
      .patch(URL)
      .set('Cookie', cookies)
      .set('x-workspace', workspace.slug)
      .send({ apiUrl: 'https://alpha.example', apiKey: 'chave-de-alpha' })

    const savedInBeta = await supertest(kernel.server)
      .patch(URL)
      .set('Cookie', cookies)
      .set('x-workspace', beta)
      .send({ apiUrl: 'https://beta.example', apiKey: 'chave-de-beta' })

    expect(savedInBeta.statusCode).toBe(200)
    expect(savedInBeta.body.apiUrl).toBe('https://beta.example')

    const fromAlpha = await supertest(kernel.server)
      .get(URL)
      .set('Cookie', cookies)
      .set('x-workspace', workspace.slug)

    expect(fromAlpha.statusCode).toBe(200)
    expect(fromAlpha.body.apiUrl).toBe('https://alpha.example')
    expect(fromAlpha.body.apiKeyConfigured).toBe(true)

    // The credential left the response, so the proof that each environment kept
    // **its own** becomes what is in the database -- and there it is encrypted, which
    // makes the proof "the two values are different and neither is the plain text".
    const stored = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      stores.docTranscriptionConfigs
        .collection()
        .find({}, { sort: { apiUrl: 1 } })
        .toArray(),
    )

    const keys = stored.map((config) => config.apiKey)
    expect(keys).toHaveLength(2)
    expect(keys[0]).not.toBe(keys[1])
    for (const key of keys) {
      expect(key).toMatch(/^enc:/)
    }
    expect(JSON.stringify(stored)).not.toContain('chave-de-alpha')
    expect(JSON.stringify(stored)).not.toContain('chave-de-beta')
  })

  /**
   * The `toConfigView` projection protected the **API**; it did not protect the **database**. A
   * dump, a backup or a read replica delivered the external API's credential
   * in clear text. Same decision (and same service) as decision #9.
   */
  it('the credential is stored encrypted, and comes back readable for its own environment', async () => {
    const { cookies, workspace } = await createAuthenticatedUser()

    await supertest(kernel.server)
      .patch(URL)
      .set('Cookie', cookies)
      .set('x-workspace', workspace.slug)
      .send({ apiUrl: 'https://alpha.example', apiKey: 'chave-em-claro' })

    const stored = itemAt(
      await TenantScope.runUnfilteredAcrossWorkspaces(() =>
        stores.docTranscriptionConfigs.collection().find({}).toArray(),
      ),
      0,
    )

    expect(stored.apiKey).not.toBe('chave-em-claro')
    expect(stored.apiKey).toMatch(/^enc:/)

    // And it stays usable: if `decrypt` did not return the value, the
    // projection would say "not configured".
    const read = await supertest(kernel.server)
      .get(URL)
      .set('Cookie', cookies)
      .set('x-workspace', workspace.slug)

    expect(read.body.apiKeyConfigured).toBe(true)
  })

  it('the document types of one environment do not leak to the other', async () => {
    const { cookies, user, workspace } = await createAuthenticatedUser()
    const beta = await joinSecondWorkspace(user._id)

    await supertest(kernel.server)
      .patch(URL)
      .set('Cookie', cookies)
      .set('x-workspace', workspace.slug)
      .send({
        documentTypes: [
          {
            id: 'contrato-alpha',
            name: 'Contrato Alpha',
            responseFields: [{ key: 'numero', label: 'Número' }],
          },
        ],
      })

    const fromBeta = await supertest(kernel.server)
      .get(URL)
      .set('Cookie', cookies)
      .set('x-workspace', beta)

    expect(fromBeta.statusCode).toBe(200)
    expect(fromBeta.body.documentTypes).toHaveLength(0)
  })

  it('the credential does not come out on either of the two config routes', async () => {
    const { cookies, workspace } = await createAuthenticatedUser()

    const saved = await supertest(kernel.server)
      .patch(URL)
      .set('Cookie', cookies)
      .set('x-workspace', workspace.slug)
      .send({ apiUrl: 'https://alpha.example', apiKey: 'chave-secreta' })

    expect(saved.statusCode).toBe(200)
    expect(JSON.stringify(saved.body)).not.toContain('chave-secreta')

    const read = await supertest(kernel.server)
      .get(URL)
      .set('Cookie', cookies)
      .set('x-workspace', workspace.slug)

    expect(read.statusCode).toBe(200)
    expect(JSON.stringify(read.body)).not.toContain('chave-secreta')
    expect(read.body.apiKeyConfigured).toBe(true)
  })

  /**
   * The upload said nothing about type or size: the kernel's global ceiling held
   * (200 MB) and any format. The file is read whole into
   * memory and re-sent to an external API -- without an allowlist, the tool was an
   * upload proxy to whatever address the config pointed at.
   */
  it('rejects a format that is not a document, before talking to the external API', async () => {
    const { cookies, workspace } = await createAuthenticatedUser()

    await configureCnh(cookies, workspace.slug)

    const sent = await supertest(kernel.server)
      .post(TRANSCRIBE_URL)
      .set('Cookie', cookies)
      .set('x-workspace', workspace.slug)
      .field('documentTypeId', 'cnh')
      .attach('file', Buffer.from('#!/bin/sh\necho oi\n'), {
        filename: 'script.sh',
        contentType: 'application/x-sh',
      })

    expect(sent.statusCode).toBe(400)
    expect(sent.body.code).toBe('DOC_FILE_TYPE_UNSUPPORTED')
  })

  it('refuses a file above the cap', async () => {
    const { cookies, workspace } = await createAuthenticatedUser()

    await configureCnh(cookies, workspace.slug)

    const sent = await supertest(kernel.server)
      .post(TRANSCRIBE_URL)
      .set('Cookie', cookies)
      .set('x-workspace', workspace.slug)
      .field('documentTypeId', 'cnh')
      .attach('file', Buffer.alloc(DOC_TRANSCRIPTION_MAX_FILE_SIZE + 1), {
        filename: 'gigante.pdf',
        contentType: 'application/pdf',
      })

    expect(sent.statusCode).toBe(400)
    expect(sent.body.code).toBe('DOC_FILE_TOO_LARGE')
  })

  /**
   * The key goes in `X-Api-Key` to the `apiUrl`. Swapping only the address sent
   * the stored key to the new server, of whoever swapped it.
   */
  it('changing the apiUrl requires the key again', async () => {
    const { cookies, workspace } = await createAuthenticatedUser()
    await supertest(kernel.server)
      .patch(URL)
      .set('Cookie', cookies)
      .set('x-workspace', workspace.slug)
      .send({ apiUrl: 'https://legitimo.example', apiKey: 'chave-secreta' })

    const moved = await supertest(kernel.server)
      .patch(URL)
      .set('Cookie', cookies)
      .set('x-workspace', workspace.slug)
      .send({ apiUrl: 'https://atacante.example' })
    expect(moved.statusCode).toBe(422)
    expect(moved.body.code).toBe('SECRET_REQUIRED_ON_ENDPOINT_CHANGE')

    const resent = await supertest(kernel.server)
      .patch(URL)
      .set('Cookie', cookies)
      .set('x-workspace', workspace.slug)
      .send({ apiUrl: 'https://novo.example', apiKey: 'chave-nova' })
    expect(resent.statusCode).toBe(200)
  })

  /**
   * With a key stored and no apiUrl yet, the rule above was skipped
   * and the first apiUrl received the stored key on the next transcribe.
   */
  it('setting the first apiUrl over a stored key also requires the key', async () => {
    const { cookies, workspace } = await createAuthenticatedUser()
    const keyOnly = await supertest(kernel.server)
      .patch(URL)
      .set('Cookie', cookies)
      .set('x-workspace', workspace.slug)
      .send({ apiKey: 'chave-secreta' })
    expect(keyOnly.statusCode).toBe(200)

    const moved = await supertest(kernel.server)
      .patch(URL)
      .set('Cookie', cookies)
      .set('x-workspace', workspace.slug)
      .send({ apiUrl: 'https://atacante.example' })
    expect(moved.statusCode).toBe(422)
    expect(moved.body.code).toBe('SECRET_REQUIRED_ON_ENDPOINT_CHANGE')
  })
})
