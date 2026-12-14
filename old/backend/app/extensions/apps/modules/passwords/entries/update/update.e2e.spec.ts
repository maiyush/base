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
 * Edit entry in the API suite (MOD-03): swapping the secret keeps the title,
 * an entry of another channel is 404, a non-member does not edit and a body outside
 * the rule is refused.
 */
describe('E2E Senhas Entry Update', () => {
  beforeEach(async () => {
    await resetVault()
  })

  function update(
    cookies: string[],
    path: string,
    body: Record<string, unknown>,
  ): supertest.Test {
    return supertest(kernel.server)
      .put(`${CHANNELS}/${path}`)
      .set('Cookie', cookies)
      .send(body)
  }

  it('swaps the secret; entry of another channel 404; a non-member 403', async () => {
    const { cookies } = await createAuthenticatedUser()
    const outsider = await vaultUser('cofre-edita-entrada')
    const channel = await createChannel(cookies, {
      name: 'Infra',
      private: false,
    })
    const other = await createChannel(cookies, { name: 'Outro', private: true })
    const entry = await createEntry(cookies, channel._id)

    const changed = await update(
      cookies,
      `${channel._id}/entries/${entry._id}`,
      { secret: 'novo' },
    )
    const elsewhere = await update(
      cookies,
      `${other._id}/entries/${entry._id}`,
      { secret: 'x' },
    )
    const foreign = await update(
      outsider.cookies,
      `${channel._id}/entries/${entry._id}`,
      { secret: 'y' },
    )

    expect(changed.statusCode).toBe(200)
    expect(changed.body).toMatchObject({ secret: 'novo', title: 'DB' })
    expect(changed.headers['cache-control']).toContain('no-store')
    expect(`${elsewhere.statusCode} ${elsewhere.body.code}`).toBe(
      '404 PASSWORDS_ENTRY_NOT_FOUND',
    )
    expect(`${foreign.statusCode} ${foreign.body.code}`).toBe(
      '403 PASSWORDS_CHANNEL_MEMBER_REQUIRED',
    )
  })

  it('rejects a malformed entry and a protocol-relative url', async () => {
    const { cookies } = await createAuthenticatedUser()

    const malformed = await update(cookies, `${MISSING_ID}/entries/abc`, {
      title: 't',
    })
    const relative = await update(
      cookies,
      `${MISSING_ID}/entries/${MISSING_ID}`,
      { url: '//attacker.tld' },
    )

    for (const response of [malformed, relative]) {
      expect(`${response.statusCode} ${response.body.code}`).toBe(
        '422 VALIDATION_ERROR',
      )
    }
  })
})
