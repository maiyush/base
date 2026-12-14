import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import SocketAuthService from '#services/socket-auth/socket-auth.service'
import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { mergeSetCookies, normalizeSetCookie } from '#tests/cookie-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E Sign Out Controller', () => {
  beforeEach(() => resetSuite())

  describe('POST /authentication/sign-out', () => {
    it('must log out successfully and clear cookies', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/authentication/sign-out')
        .set('Cookie', mergeSetCookies([cookies]))
        .send({})

      expect(response.statusCode).toBe(200)
      expect(response.body.message).toBe('Logout realizado com sucesso')

      const responseCookies = normalizeSetCookie(response.headers['set-cookie'])
      expect(responseCookies.some((c) => c.includes('accessToken=;'))).toBe(
        true,
      )
      expect(responseCookies.some((c) => c.includes('refreshToken=;'))).toBe(
        true,
      )
      expect(responseCookies.some((c) => c.includes('activeAccountId=;'))).toBe(
        true,
      )
    })

    it('ends the open sockets of the account that signed out (backend-fastify.md §13 item 1)', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const disconnect = vi.spyOn(
        getInstanceByToken(SocketAuthService),
        'disconnectUser',
      )

      await supertest(kernel.server)
        .post('/authentication/sign-out')
        .set('Cookie', mergeSetCookies([cookies]))
        .send({})
        .expect(200)

      expect(disconnect).toHaveBeenCalledWith(user._id)
    })

    it('must remove only the active account when there is another authenticated account', async () => {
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

      const secondSignIn = await supertest(kernel.server)
        .post('/authentication/sign-in')
        .set('Cookie', mergeSetCookies([firstSignIn.headers['set-cookie']]))
        .send({ email: second.user.email, password: 'password123' })

      // After two sign-ins: accessToken/refreshToken (fixed name) of the active account
      // (id2), accountSessions keeps the inactive one (id1), activeAccountId=<id2>.
      const cookiesBeforeSignOut = mergeSetCookies([
        firstSignIn.headers['set-cookie'],
        secondSignIn.headers['set-cookie'],
      ])

      const response = await supertest(kernel.server)
        .post('/authentication/sign-out')
        .set('Cookie', cookiesBeforeSignOut)
        .send({})

      expect(response.statusCode).toBe(200)
      expect(response.body.activeAccountId).toBe(first.user._id)

      // After the logout: <id2> leaves and activeAccountId moves to <id1>.
      const cookiesAfterSignOut = mergeSetCookies([
        firstSignIn.headers['set-cookie'],
        secondSignIn.headers['set-cookie'],
        response.headers['set-cookie'],
      ])

      const profile = await supertest(kernel.server)
        .get('/profile')
        .set('Cookie', cookiesAfterSignOut)

      expect(profile.statusCode).toBe(200)
      expect(profile.body.email).toBe(first.user.email)
    })

    it('does not promote an account whose kept session was revoked', async () => {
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

      const secondSignIn = await supertest(kernel.server)
        .post('/authentication/sign-in')
        .set('Cookie', mergeSetCookies([firstSignIn.headers['set-cookie']]))
        .send({ email: second.user.email, password: 'password123' })

      // It is what the password change, the deactivation and the trash do to the account
      // that stayed kept in `accountSessions`.
      await stores.users
        .collection()
        .updateOne({ _id: first.user._id }, { $inc: { sessionVersion: 1 } })

      const response = await supertest(kernel.server)
        .post('/authentication/sign-out')
        .set(
          'Cookie',
          mergeSetCookies([
            firstSignIn.headers['set-cookie'],
            secondSignIn.headers['set-cookie'],
          ]),
        )
        .send({})

      // Without the check, the logout promoted the revoked account and issued a new
      // token pair for it.
      expect(response.statusCode).toBe(200)
      expect(response.body.activeAccountId).toBeNull()

      const responseCookies = normalizeSetCookie(response.headers['set-cookie'])
      expect(
        responseCookies.some((cookie) => cookie.includes('accessToken=;')),
      ).toBe(true)
    })

    it('spends the stored refresh tokens when signing out of all accounts', async () => {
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

      const signOut = await supertest(kernel.server)
        .post('/authentication/sign-out')
        .set(
          'Cookie',
          mergeSetCookies([
            firstSignIn.headers['set-cookie'],
            secondSignIn.headers['set-cookie'],
          ]),
        )
        .send({ all: true })
      expect(signOut.statusCode).toBe(200)

      // A copy of the inactive account's refresh token no longer renews.
      const refresh = await supertest(kernel.server)
        .post('/authentication/refresh-token')
        .set('Cookie', firstCookies)
        .send({})

      expect(refresh.statusCode).toBe(401)
    })
  })
})

describe('E2E Sign Out refusals', () => {
  beforeEach(() => resetSuite())

  it('answers 422 VALIDATION_ERROR for a non boolean all', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .post('/authentication/sign-out')
      .set('Cookie', cookies)
      .send({ all: 'talvez' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers 401 AUTHENTICATION_REQUIRED without a session', async () => {
    const response = await supertest(kernel.server)
      .post('/authentication/sign-out')
      .send({})

    expect(response.statusCode).toBe(401)
    expect(response.body.code).toBe('AUTHENTICATION_REQUIRED')
  })
})

describe('E2E Sign Out access token', () => {
  beforeEach(() => resetSuite())

  it('stops accepting the access token issued before a sign-out of all accounts', async () => {
    const { cookies } = await createAuthenticatedUser()

    const signedOut = await supertest(kernel.server)
      .post('/authentication/sign-out')
      .set('Cookie', cookies)
      .send({ all: true })
    expect(signedOut.statusCode).toBe(200)

    const response = await supertest(kernel.server)
      .get('/profile')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(401)
    expect(response.body.code).toBe('AUTHENTICATION_REQUIRED')
  })
})
