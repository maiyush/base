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
 * Delete entry in the API suite (MOD-03): returns the id, the second time is
 * 404, an entry of another channel is 404, a non-member does not delete and a
 * malformed channel is 422.
 */
describe('E2E Senhas Entry Delete', () => {
  beforeEach(async () => {
    await resetVault()
  })

  function remove(cookies: string[], path: string): supertest.Test {
    return supertest(kernel.server)
      .delete(`${CHANNELS}/${path}`)
      .set('Cookie', cookies)
  }

  it('deletes once; again or through another channel 404; a non-member 403', async () => {
    const { cookies } = await createAuthenticatedUser()
    const outsider = await vaultUser('cofre-apaga-entrada')
    const channel = await createChannel(cookies, {
      name: 'Infra',
      private: false,
    })
    const other = await createChannel(cookies, { name: 'Outro', private: true })
    const entry = await createEntry(cookies, channel._id)
    const own = `${channel._id}/entries/${entry._id}`

    const foreign = await remove(outsider.cookies, own)
    const elsewhere = await remove(cookies, `${other._id}/entries/${entry._id}`)
    const removed = await remove(cookies, own)
    const again = await remove(cookies, own)
    const malformed = await remove(cookies, `abc/entries/${MISSING_ID}`)

    expect(`${foreign.statusCode} ${foreign.body.code}`).toBe(
      '403 PASSWORDS_CHANNEL_MEMBER_REQUIRED',
    )
    expect(`${elsewhere.statusCode} ${elsewhere.body.code}`).toBe(
      '404 PASSWORDS_ENTRY_NOT_FOUND',
    )
    expect(removed.statusCode).toBe(200)
    expect(removed.body).toEqual({ _id: entry._id })
    expect(`${again.statusCode} ${again.body.code}`).toBe(
      '404 PASSWORDS_ENTRY_NOT_FOUND',
    )
    expect(`${malformed.statusCode} ${malformed.body.code}`).toBe(
      '422 VALIDATION_ERROR',
    )
  })
})
