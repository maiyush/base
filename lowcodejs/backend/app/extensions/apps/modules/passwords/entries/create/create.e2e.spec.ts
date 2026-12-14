import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import {
  CHANNELS,
  createChannel,
  MISSING_ID,
  resetVault,
  vaultUser,
} from '#tests/passwords-api-fixtures'

/**
 * Create entry in the API suite (MOD-03): the response carries the open secret,
 * the author and `Cache-Control: no-store`; a non-member does not create; a body
 * outside the rule is refused.
 */
describe('E2E Senhas Entry Create', () => {
  beforeEach(async () => {
    await resetVault()
  })

  function create(
    cookies: string[],
    channelId: string,
    body: Record<string, unknown>,
  ): supertest.Test {
    return supertest(kernel.server)
      .post(`${CHANNELS}/${channelId}/entries`)
      .set('Cookie', cookies)
      .send(body)
  }

  it('returns the secret, the author and no-store; a non-member gets 403', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const outsider = await vaultUser('cofre-entrada')
    const channel = await createChannel(cookies, {
      name: 'Infra',
      private: false,
    })

    const created = await create(cookies, channel._id, {
      title: 'DB',
      secret: 'p@ss',
      username: 'root',
      url: 'https://db.exemplo',
      notes: 'nota',
    })
    const foreign = await create(outsider.cookies, channel._id, {
      title: 'x',
      secret: 'y',
    })

    expect(created.statusCode).toBe(201)
    expect(created.body).toMatchObject({
      title: 'DB',
      secret: 'p@ss',
      notes: 'nota',
      username: 'root',
      author: expect.objectContaining({ _id: user._id }),
    })
    expect(created.headers['cache-control']).toContain('no-store')
    expect(`${foreign.statusCode} ${foreign.body.code}`).toBe(
      '403 PASSWORDS_CHANNEL_MEMBER_REQUIRED',
    )
  })

  it('rejects a malformed channel, javascript url, empty title and missing secret', async () => {
    const { cookies } = await createAuthenticatedUser()
    const cases: Array<[string, Record<string, unknown>]> = [
      ['abc', { title: 't', secret: 's' }],
      [MISSING_ID, { title: 't', secret: 's', url: 'javascript:alert(1)' }],
      [MISSING_ID, { title: '', secret: 's' }],
      [MISSING_ID, { title: 't' }],
    ]

    for (const [channelId, body] of cases) {
      const response = await create(cookies, channelId, body)
      expect(
        `${response.statusCode} ${response.body.code}`,
        JSON.stringify(body),
      ).toBe('422 VALIDATION_ERROR')
    }
  })
})
