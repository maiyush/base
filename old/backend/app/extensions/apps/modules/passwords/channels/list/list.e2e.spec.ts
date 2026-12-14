import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import {
  CHANNELS,
  createChannel,
  createEntry,
  resetVault,
  vaultUser,
} from '#tests/passwords-api-fixtures'

/**
 * List channels in the API suite (MOD-03): someone else's private channel stays out in
 * both directions, the public one shows up without the e-mail of non-members, and the
 * entry count comes without a secret.
 */
describe('E2E Senhas Channel List', () => {
  beforeEach(async () => {
    await resetVault()
  })

  function list(cookies: string[]): supertest.Test {
    return supertest(kernel.server).get(CHANNELS).set('Cookie', cookies)
  }

  it('a foreign private one out, public in without e-mail; count without secret', async () => {
    const owner = await createAuthenticatedUser()
    const outsider = await vaultUser('cofre-lista')
    const hidden = await createChannel(owner.cookies, {
      name: 'Priv',
      private: true,
    })
    const open = await createChannel(owner.cookies, {
      name: 'Pub',
      private: false,
    })
    await createEntry(owner.cookies, open._id, { title: 'T', secret: 'p@ss' })
    const theirs = await createChannel(outsider.cookies, {
      name: 'Do outro',
      private: true,
    })

    const forOutsider = await list(outsider.cookies)
    const forOwner = await list(owner.cookies)
    const outsiderIds = forOutsider.body.map(
      (item: { _id: string }) => item._id,
    )
    const ownerIds = forOwner.body.map((item: { _id: string }) => item._id)
    const mine = forOwner.body.find(
      (item: { _id: string }) => item._id === open._id,
    )

    expect(outsiderIds).not.toContain(hidden._id)
    expect(outsiderIds).toContain(open._id)
    expect(JSON.stringify(forOutsider.body)).not.toContain(owner.user.email)
    expect(ownerIds).not.toContain(theirs._id)
    expect(mine.entriesCount).toBe(1)
    expect(JSON.stringify(forOwner.body)).not.toContain('p@ss')
  })
})
