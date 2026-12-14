import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import {
  DOC_CONFIG,
  DOC_TRANSCRIBE,
  PNG_HEADER,
  resetDocTranscription,
} from '#tests/doc-transcription-api-fixtures'

/**
 * Read the transcriber config in the API suite (TOOL-05): only the four public
 * keys; the three transcriber routes are the administrator's (403 for the
 * regular account) and ask for a session (401).
 */
describe('E2E Doc Transcription Config Show', () => {
  beforeEach(async () => {
    await resetDocTranscription()
  })

  it('only the four public keys', async () => {
    const { cookies, workspace } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .get(DOC_CONFIG)
      .set('Cookie', cookies)
      .set('x-workspace', workspace.slug)

    expect(response.statusCode).toBe(200)
    expect(Object.keys(response.body).sort()).toEqual([
      'apiKeyConfigured',
      'apiUrl',
      'documentTypes',
      'model',
    ])
  })

  it('account without an administrator role 403 and visitor 401 on the three routes', async () => {
    const { workspace } = await createAuthenticatedUser()
    const common = await createAuthenticatedUserInGroup({
      groupSlug: 'transcritor-comum',
      groupName: 'Comum',
      permissionSlugs: [],
      email: 'transcritor-comum@lowcodejs.test',
    })
    const routes = (cookies: string[]): Array<() => supertest.Test> => [
      (): supertest.Test =>
        supertest(kernel.server)
          .get(DOC_CONFIG)
          .set('Cookie', cookies)
          .set('x-workspace', workspace.slug),
      (): supertest.Test =>
        supertest(kernel.server)
          .patch(DOC_CONFIG)
          .set('Cookie', cookies)
          .set('x-workspace', workspace.slug)
          .send({ model: 'x' }),
      (): supertest.Test =>
        supertest(kernel.server)
          .post(DOC_TRANSCRIBE)
          .set('Cookie', cookies)
          .set('x-workspace', workspace.slug)
          .field('documentTypeId', 'rg')
          .attach('file', PNG_HEADER, {
            filename: 'doc.png',
            contentType: 'image/png',
          }),
    ]

    const forbidden: string[] = []
    // Each request is born on the spot: supertest starts the server when creating the Test.
    for (const request of routes(common.cookies)) {
      const response = await request()
      forbidden.push(`${response.statusCode} ${response.body.code}`)
    }
    const anonymous: string[] = []
    for (const request of routes([])) {
      const response = await request()
      anonymous.push(`${response.statusCode} ${response.body.code}`)
    }

    expect(new Set(forbidden)).toEqual(new Set(['403 FORBIDDEN']))
    expect(new Set(anonymous)).toEqual(new Set(['401 AUTHENTICATION_REQUIRED']))
  })
})
