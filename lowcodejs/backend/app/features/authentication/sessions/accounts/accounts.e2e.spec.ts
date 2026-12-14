import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { cleanDatabase, openTwoAccounts } from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'

/**
 * The browser's authenticated accounts that are still valid. A removed account leaves the
 * list and the cookie, and the active one only stays active if it survived.
 */
describe('E2E Authentication Accounts Controller', () => {
  beforeEach(() => cleanDatabase())

  describe('GET /authentication/accounts', () => {
    it('lists the two open accounts and marks the active one', async () => {
      const { first, second, cookies } = await openTwoAccounts()

      const response = await supertest(kernel.server)
        .get('/authentication/accounts')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.activeAccountId).toBe(second.user._id)
      expect(
        response.body.accounts.map(
          (account: { email: string }) => account.email,
        ),
      ).toEqual(expect.arrayContaining([first.user.email, second.user.email]))
      // The response is the account's showcase, never the hash.
      expect(JSON.stringify(response.body)).not.toContain('password')
    })

    it('an account that went to the trash leaves the list', async () => {
      const { first, cookies } = await openTwoAccounts()
      await stores.users
        .collection()
        .updateOne(
          { _id: first.user._id },
          { $set: { trashed: true, trashedAt: new Date() } },
        )

      const response = await supertest(kernel.server)
        .get('/authentication/accounts')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(
        response.body.accounts.map((account: { _id: string }) => account._id),
      ).not.toContain(first.user._id)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server).get(
        '/authentication/accounts',
      )

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Authentication Accounts revoked session', () => {
  beforeEach(() => cleanDatabase())

  it('leaves out an account whose session was revoked by a deactivation', async () => {
    const { first, second, cookies } = await openTwoAccounts()
    await stores.users
      .collection()
      .updateOne({ _id: first.user._id }, { $inc: { sessionVersion: 1 } })

    const response = await supertest(kernel.server)
      .get('/authentication/accounts')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    expect(
      response.body.accounts.map((account: { _id: string }) => account._id),
    ).toEqual([second.user._id])
  })
})
