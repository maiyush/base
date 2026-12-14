import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import {
  CHANNELS,
  createChannel,
  createEntry,
  MISSING_ID,
  resetVault,
  vaultUser,
} from '#tests/passwords-api-fixtures'

/**
 * List entries in the API suite (MOD-03): a member reads the secrets with
 * `no-store`; someone else's private channel is denied, including to MASTER; a
 * malformed id is 422.
 */
describe('E2E Senhas Entry List', () => {
  beforeEach(async () => {
    await resetVault()
  })

  function list(cookies: string[], channelId: string): supertest.Test {
    return supertest(kernel.server)
      .get(`${CHANNELS}/${channelId}/entries`)
      .set('Cookie', cookies)
  }

  it('a member reads with no-store; a foreign private one is 404, like a missing one, even for MASTER', async () => {
    const { cookies } = await createAuthenticatedUser()
    const outsider = await vaultUser('cofre-le')
    const channel = await createChannel(cookies, {
      name: 'Infra',
      private: true,
    })
    await createEntry(cookies, channel._id, { title: 'DB', secret: 'p@ss' })
    const theirs = await createChannel(outsider.cookies, {
      name: 'Do outro',
      private: true,
    })

    const own = await list(cookies, channel._id)
    const foreign = await list(outsider.cookies, channel._id)
    const masterOnTheirs = await list(cookies, theirs._id)
    const malformed = await list(cookies, 'abc')

    expect(own.statusCode).toBe(200)
    // The listing leaves the secret out; the entry read opens it.
    expect(own.body.map((entry: { title: string }) => entry.title)).toEqual([
      'DB',
    ])
    expect(JSON.stringify(own.body)).not.toContain('p@ss')
    const shown = await supertest(kernel.server)
      .get(`${CHANNELS}/${channel._id}/entries/${own.body[0]._id}`)
      .set('Cookie', cookies)
    expect(shown.statusCode).toBe(200)
    expect(shown.body.secret).toBe('p@ss')
    expect(shown.headers['cache-control']).toContain('no-store')
    const shownByOutsider = await supertest(kernel.server)
      .get(`${CHANNELS}/${channel._id}/entries/${own.body[0]._id}`)
      .set('Cookie', outsider.cookies)
    const missing = await list(cookies, MISSING_ID)
    // backend.md §4.6: a private channel the actor is not in does not exist for them.
    for (const response of [shownByOutsider, foreign, masterOnTheirs]) {
      expect(`${response.statusCode} ${response.body.code}`).toBe(
        '404 PASSWORDS_CHANNEL_NOT_FOUND',
      )
      expect(response.body.message).toBe(missing.body.message)
    }
    expect(`${malformed.statusCode} ${malformed.body.code}`).toBe(
      '422 VALIDATION_ERROR',
    )
  })
})
