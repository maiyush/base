import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import SocketAuthService from '#services/socket-auth/socket-auth.service'
import { kernel } from '#start/kernel'
import { createAuthenticatedUser, openTwoAccounts } from '#tests/auth-fixtures'
import { mergeSetCookies, normalizeSetCookie } from '#tests/cookie-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  seedRecoveryToken,
  seedUserWithPassword,
} from '#tests/user-seed-fixtures'

describe('E2E Switch Account Controller', () => {
  beforeEach(() => resetSuite())

  describe('POST /authentication/switch-account', () => {
    it('switches to the inactive account', async () => {
      const { inactiveAccountId, cookies } = await openTwoAccounts()

      const response = await supertest(kernel.server)
        .post('/authentication/switch-account')
        .set('Cookie', cookies)
        .send({ accountId: inactiveAccountId })

      expect(response.statusCode).toBe(200)
      expect(response.body.activeAccountId).toBe(inactiveAccountId)
    })

    it('ends the open sockets of the account that stopped being active (backend-fastify.md §13 item 1)', async () => {
      const { inactiveAccountId, second, cookies } = await openTwoAccounts()
      const disconnect = vi.spyOn(
        getInstanceByToken(SocketAuthService),
        'disconnectUser',
      )

      await supertest(kernel.server)
        .post('/authentication/switch-account')
        .set('Cookie', cookies)
        .send({ accountId: inactiveAccountId })
        .expect(200)

      // `second` signed in last: it is the active one that gives way.
      expect(disconnect).toHaveBeenCalledWith(second.user._id)
    })

    it('refuses the switch when the kept session was revoked', async () => {
      const { inactiveAccountId, cookies } = await openTwoAccounts()

      // It is what the password change, the deactivation and the trash do.
      await stores.users
        .collection()
        .updateOne({ _id: inactiveAccountId }, { $inc: { sessionVersion: 1 } })

      const response = await supertest(kernel.server)
        .post('/authentication/switch-account')
        .set('Cookie', cookies)
        .send({ accountId: inactiveAccountId })

      // Without the `sessionVersion` check this came back 200 with a new token
      // pair: the revocation was bypassed by switching accounts.
      expect(response.statusCode).toBe(401)
      expect(response.body.code).toBe('SESSION_REVOKED')

      const responseCookies = Array.from<string>(
        response.headers['set-cookie'] ?? [],
      )
      expect(
        responseCookies.some((cookie) => cookie.includes('accountSessions=;')),
      ).toBe(true)
    })

    it('refuses a stored refresh token that a sign-out already revoked', async () => {
      const first = await createAuthenticatedUser({
        email: 'first@example.com',
        name: 'First User',
      })
      const second = await createAuthenticatedUser({
        email: 'second@example.com',
        name: 'Second User',
      })

      const firstSignIn = await supertest(kernel.server)
        .post('/authentication/sign-in')
        .send({ email: first.user.email, password: 'password123' })
      const firstCookies = mergeSetCookies([firstSignIn.headers['set-cookie']])

      const secondSignIn = await supertest(kernel.server)
        .post('/authentication/sign-in')
        .set('Cookie', firstCookies)
        .send({ email: second.user.email, password: 'password123' })

      // The first account signs out in its own browser: its refresh token,
      // the one the second browser keeps in `accountSessions`, is spent.
      const signOut = await supertest(kernel.server)
        .post('/authentication/sign-out')
        .set('Cookie', firstCookies)
        .send({})
      expect(signOut.statusCode).toBe(200)

      const response = await supertest(kernel.server)
        .post('/authentication/switch-account')
        .set(
          'Cookie',
          mergeSetCookies([
            firstSignIn.headers['set-cookie'],
            secondSignIn.headers['set-cookie'],
          ]),
        )
        .send({ accountId: first.user._id })

      expect(response.statusCode).toBe(401)
      expect(response.body.code).toBe('SESSION_REVOKED')
    })
  })
})

describe('E2E Switch Account refusals', () => {
  beforeEach(() => resetSuite())

  it('answers 401 AUTH_ACCOUNT_NOT_FOUND for an account this browser never signed in', async () => {
    const { cookies } = await openTwoAccounts()

    const response = await supertest(kernel.server)
      .post('/authentication/switch-account')
      .set('Cookie', cookies)
      .send({ accountId: '507f1f77bcf86cd799439011' })

    expect(response.statusCode).toBe(401)
    expect(response.body.code).toBe('AUTH_ACCOUNT_NOT_FOUND')
  })

  it('answers 422 VALIDATION_ERROR without an account id', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .post('/authentication/switch-account')
      .set('Cookie', cookies)
      .send({})

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('accountId')
  })
})

describe('E2E Switch Account more refusals', () => {
  beforeEach(() => resetSuite(stores.validationTokens))

  it('answers 200 to the account already active and touches no cookie', async () => {
    const { second, cookies } = await openTwoAccounts()

    const response = await supertest(kernel.server)
      .post('/authentication/switch-account')
      .set('Cookie', cookies)
      .send({ accountId: second.user._id })

    expect(response.statusCode).toBe(200)
    expect(response.body).toEqual({ activeAccountId: second.user._id })
    expect(response.headers['set-cookie']).toBeUndefined()
  })

  it('answers 401 SESSION_REVOKED when the stored account went to the trash', async () => {
    const { inactiveAccountId, cookies } = await openTwoAccounts()
    await stores.users
      .collection()
      .updateOne(
        { _id: inactiveAccountId },
        { $set: { trashed: true, trashedAt: new Date() } },
      )

    const response = await supertest(kernel.server)
      .post('/authentication/switch-account')
      .set('Cookie', cookies)
      .send({ accountId: inactiveAccountId })

    expect(response.statusCode).toBe(401)
    expect(response.body.code).toBe('SESSION_REVOKED')
  })

  it('answers 401 AUTHENTICATION_REQUIRED without a session', async () => {
    const response = await supertest(kernel.server)
      .post('/authentication/switch-account')
      .send({ accountId: 'x' })

    expect(response.statusCode).toBe(401)
    expect(response.body.code).toBe('AUTHENTICATION_REQUIRED')
  })

  it('does not turn a recovery session into a full one', async () => {
    const { user: recovering } = await seedUserWithPassword({
      email: 'recupera@example.com',
      password: 'S3nha@123A',
    })
    await seedRecoveryToken(String(recovering._id), '12345678')
    const validated = await supertest(kernel.server)
      .post('/authentication/recovery/validate-code')
      .send({ code: '12345678', email: 'recupera@example.com' })
    expect(validated.statusCode).toBe(200)
    const other = await createAuthenticatedUser({ email: 'outra@example.com' })
    const signedIn = await supertest(kernel.server)
      .post('/authentication/sign-in')
      .set('Cookie', normalizeSetCookie(validated.headers['set-cookie']))
      .send({ email: other.user.email, password: 'password123' })
    expect(signedIn.statusCode).toBe(204)
    const jar = mergeSetCookies([
      validated.headers['set-cookie'],
      signedIn.headers['set-cookie'],
    ])

    const switched = await supertest(kernel.server)
      .post('/authentication/switch-account')
      .set('Cookie', jar)
      .send({ accountId: String(recovering._id) })
    const profile = await supertest(kernel.server)
      .get('/profile')
      .set(
        'Cookie',
        mergeSetCookies([
          validated.headers['set-cookie'],
          signedIn.headers['set-cookie'],
          switched.headers['set-cookie'],
        ]),
      )

    if (switched.statusCode === 200) {
      expect(profile.statusCode).toBe(403)
      expect(profile.body.code).toBe('SESSION_SCOPE_FORBIDDEN')
    }
    if (switched.statusCode !== 200) {
      expect(switched.statusCode).toBeGreaterThanOrEqual(400)
    }
  })
})
