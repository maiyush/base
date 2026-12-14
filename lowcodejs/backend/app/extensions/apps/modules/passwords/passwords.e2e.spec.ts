import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import PasswordChannelMongoRepository from '#extensions/apps/modules/passwords/repositories/password-channel/password-channel.mongo.repository'
import type { PasswordChannelRepository } from '#extensions/apps/modules/passwords/repositories/password-channel/password-channel.repository'
import { kernel } from '#start/kernel'
import {
  createIsolatedPair,
  type IsolatedWorkspace,
} from '#tests/auth-fixtures'
import { setExtensionEnabled } from '#tests/extension-seed-fixtures'
import { stores } from '#tests/stores-fixtures'

const BASE = '/e/apps/passwords'

/**
 * Isolation of the password vault between environments.
 *
 * The vault was global to the installation: a channel with `private: false` is visible to
 * any authenticated account, and `GET .../entries` returns the **decrypted**
 * `secret`. Without per-environment scope, an account freshly registered in
 * environment B read the whole vault of environment A.
 *
 * The two accounts are members of different environments and neither has instance
 * authority: an installation MASTER bypasses the environment guard by
 * design, and the spec would be measuring the bypass.
 */
describe('E2E Senhas Isolation', () => {
  beforeEach(async () => {
    await stores.users.collection().deleteMany({})
    await stores.workspaceMembers.collection().deleteMany({})
    await stores.workspaces.collection().deleteMany({})
    // Scoped: outside a request the `deleteMany` of a scoped model throws without
    // the maintenance plane.
    await TenantScope.runUnfilteredAcrossWorkspaces(async () => {
      await stores.userGroups.collection().deleteMany({})
      await stores.extensionWorkspaceStates.collection().deleteMany({})
      await stores.passwordChannels.collection().deleteMany({})
      await stores.passwordEntries.collection().deleteMany({})
    })
  })

  async function makePair(): Promise<{
    alpha: IsolatedWorkspace
    beta: IsolatedWorkspace
  }> {
    // The module is guarded by `USE_PASSWORD_VAULT`: without the capability every
    // route answers 403, and the spec would end up measuring the permission guard
    // instead of the isolation between environments, which is what it exists to prove.
    const pair = await createIsolatedPair('passwords', ['USE_PASSWORD_VAULT'])

    // The module lives in the `apps` package, which is born disabled; without this every route
    // answers 404 through `ExtensionActiveMiddleware` and the spec would pass for the
    // wrong reason.
    for (const target of [pair.alpha, pair.beta]) {
      await setExtensionEnabled({
        pkg: 'apps',
        extensionId: 'passwords',
        workspace: target.workspace,
      })
    }

    return pair
  }

  // Mongo runs without a transaction (DECISIONS #69): the channel, the root, goes
  // last, so a failed delete keeps it and the second DELETE finishes the job
  // (backend-fastify.md §4, destructive and re-runnable).
  it('a delete that fails on the channel keeps it, and the second DELETE finishes', async () => {
    const { alpha } = await makePair()

    const channel = await supertest(kernel.server)
      .post(`${BASE}/channels`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ name: 'Cofre Alpha', private: true })
    await supertest(kernel.server)
      .post(`${BASE}/channels/${channel.body._id}/entries`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ title: 'Banco', secret: 'senha' })

    const failing = vi
      .spyOn(
        getInstanceByToken<PasswordChannelRepository>(
          PasswordChannelMongoRepository,
        ),
        'delete',
      )
      .mockRejectedValueOnce(new Error('delete failed on purpose'))
    const removed = await supertest(kernel.server)
      .delete(`${BASE}/channels/${channel.body._id}`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
    failing.mockRestore()

    expect(removed.statusCode).toBe(500)
    expect(removed.body.code).toBe('PASSWORDS_CHANNEL_REMOVE_ERROR')

    const listed = await supertest(kernel.server)
      .get(`${BASE}/channels`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
    expect(listed.body.map((item: { _id: string }) => item._id)).toContain(
      channel.body._id,
    )

    const retried = await supertest(kernel.server)
      .delete(`${BASE}/channels/${channel.body._id}`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
    expect(retried.statusCode).toBe(200)
    const left = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      stores.passwordEntries
        .collection()
        .countDocuments({ channel: channel.body._id }),
    )
    expect(left).toBe(0)
  })

  it('a public channel of one environment does not show up in the listing of the other', async () => {
    const { alpha, beta } = await makePair()

    const created = await supertest(kernel.server)
      .post(`${BASE}/channels`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ name: 'Cofre Alpha', private: false })

    expect(created.statusCode).toBe(201)

    const fromBeta = await supertest(kernel.server)
      .get(`${BASE}/channels`)
      .set('Cookie', beta.member.cookies)
      .set('x-workspace', beta.workspace.slug)

    expect(fromBeta.statusCode).toBe(200)
    const ids = fromBeta.body.map((channel: { _id: string }) => channel._id)
    expect(ids).not.toContain(created.body._id)
  })

  it('a secret of one environment is not decrypted for the other', async () => {
    const { alpha, beta } = await makePair()

    const channel = await supertest(kernel.server)
      .post(`${BASE}/channels`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ name: 'Cofre Alpha', private: false })

    const entry = await supertest(kernel.server)
      .post(`${BASE}/channels/${channel.body._id}/entries`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ title: 'Banco de dados', secret: 'senha-secreta-de-alpha' })

    expect(entry.statusCode).toBe(201)

    const fromBeta = await supertest(kernel.server)
      .get(`${BASE}/channels/${channel.body._id}/entries`)
      .set('Cookie', beta.member.cookies)
      .set('x-workspace', beta.workspace.slug)

    expect(fromBeta.statusCode).toBe(404)
    expect(JSON.stringify(fromBeta.body)).not.toContain(
      'senha-secreta-de-alpha',
    )
  })

  it('an entry created in one environment is not listed in the same-name channel of the other', async () => {
    const { alpha, beta } = await makePair()

    const alphaChannel = await supertest(kernel.server)
      .post(`${BASE}/channels`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ name: 'Infra', private: false })

    await supertest(kernel.server)
      .post(`${BASE}/channels/${alphaChannel.body._id}/entries`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ title: 'Root', secret: 'segredo-alpha' })

    const betaChannel = await supertest(kernel.server)
      .post(`${BASE}/channels`)
      .set('Cookie', beta.member.cookies)
      .set('x-workspace', beta.workspace.slug)
      .send({ name: 'Infra', private: false })

    const betaEntries = await supertest(kernel.server)
      .get(`${BASE}/channels/${betaChannel.body._id}/entries`)
      .set('Cookie', beta.member.cookies)
      .set('x-workspace', beta.workspace.slug)

    expect(betaEntries.statusCode).toBe(200)
    expect(betaEntries.body).toHaveLength(0)
  })
  /**
   * The at-rest format, checked through the real route: `enc:v2`, bound
   * to the channel by the AAD. The collection never sees the plaintext.
   */
  it('the entry is stored encrypted in the new format', async () => {
    const { alpha } = await makePair()

    const channel = await supertest(kernel.server)
      .post(`${BASE}/channels`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ name: 'Cofre Alpha', private: true })

    const entry = await supertest(kernel.server)
      .post(`${BASE}/channels/${channel.body._id}/entries`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({
        title: 'Banco de dados',
        secret: 'senha-secreta-de-alpha',
        notes: 'anotacao-secreta',
      })

    expect(entry.statusCode).toBe(201)

    const stored = await TenantScope.runWithWorkspaceScope(
      alpha.workspace,
      () =>
        stores.passwordEntries
          .collection()
          .findOne({ title: 'Banco de dados' }),
    )

    expect(stored?.secret).toMatch(/^enc:v2:/)
    expect(stored?.notes).toMatch(/^enc:v2:/)
    expect(JSON.stringify(stored)).not.toContain('senha-secreta-de-alpha')
    expect(JSON.stringify(stored)).not.toContain('anotacao-secreta')
  })

  /**
   * An unreadable entry (swapped key, tampered byte in the database) brought down the
   * whole listing with 500: `decrypt` threw and the exception climbed up to the
   * use-case `catch`. Now the field answers empty and the channel's other entries
   * stay readable.
   */
  it('an unreadable entry does not bring down the channel listing', async () => {
    const { alpha } = await makePair()

    const channel = await supertest(kernel.server)
      .post(`${BASE}/channels`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ name: 'Cofre Alpha', private: true })

    for (const title of ['Intacta', 'Corrompida']) {
      await supertest(kernel.server)
        .post(`${BASE}/channels/${channel.body._id}/entries`)
        .set('Cookie', alpha.member.cookies)
        .set('x-workspace', alpha.workspace.slug)
        .send({ title, secret: `senha-de-${title}` })
    }

    // The ciphertext tampered in the database, which is the real scenario: GCM authenticates,
    // so it does not open with any key.
    await TenantScope.runWithWorkspaceScope(alpha.workspace, () =>
      stores.passwordEntries.collection().updateOne(
        { title: 'Corrompida' },
        {
          $set: {
            secret: 'enc:v2:YWFhYWFhYWFhYWFh:YmJiYmJiYmJiYmJiYmJiYg==:Y2Nj',
          },
        },
      ),
    )

    const listed = await supertest(kernel.server)
      .get(`${BASE}/channels/${channel.body._id}/entries`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(listed.statusCode).toBe(200)
    expect(listed.body).toHaveLength(2)

    // The secret leaves through the entry read: the corrupted one answers empty.
    const byTitle = new Map<string, string>()
    for (const entry of listed.body) {
      const shown = await supertest(kernel.server)
        .get(`${BASE}/channels/${channel.body._id}/entries/${entry._id}`)
        .set('Cookie', alpha.member.cookies)
        .set('x-workspace', alpha.workspace.slug)
      byTitle.set(shown.body.title, shown.body.secret)
    }
    expect(byTitle.get('Intacta')).toBe('senha-de-Intacta')
    expect(byTitle.get('Corrompida')).toBe('')
  })
})
