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
 * Edit channel in the API suite (MOD-03): renaming keeps the rest, only the owner
 * edits, a channel that does not exist is 404 and a malformed id is 422.
 */
describe('E2E Senhas Channel Update', () => {
  beforeEach(async () => {
    await resetVault()
  })

  function update(
    cookies: string[],
    id: string,
    body: Record<string, unknown>,
  ): supertest.Test {
    return supertest(kernel.server)
      .put(`${CHANNELS}/${id}`)
      .set('Cookie', cookies)
      .send(body)
  }

  it('renaming keeps private; another account 403; non-existent 404; malformed id 422', async () => {
    const { cookies } = await createAuthenticatedUser()
    const outsider = await vaultUser('cofre-edita')
    const channel = await createChannel(cookies, {
      name: 'Infra',
      private: false,
    })

    const renamed = await update(cookies, channel._id, { name: 'Infra 2' })
    const foreign = await update(outsider.cookies, channel._id, { name: 'x' })
    const missing = await update(cookies, MISSING_ID, { name: 'x' })
    const malformed = await update(cookies, 'abc', { name: 'x' })

    expect(renamed.statusCode).toBe(200)
    expect(renamed.body).toMatchObject({ name: 'Infra 2', private: false })
    expect(`${foreign.statusCode} ${foreign.body.code}`).toBe(
      '403 PASSWORDS_CHANNEL_OWNER_REQUIRED',
    )
    expect(`${missing.statusCode} ${missing.body.code}`).toBe(
      '404 PASSWORDS_CHANNEL_NOT_FOUND',
    )
    expect(`${malformed.statusCode} ${malformed.body.code}`).toBe(
      '422 VALIDATION_ERROR',
    )
  })
})
