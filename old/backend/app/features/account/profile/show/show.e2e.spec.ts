import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { mergeSetCookies, normalizeSetCookie } from '#tests/cookie-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { resetRateLimit } from '#tests/rate-limit-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  seedRecoveryToken,
  seedUserWithPassword,
} from '#tests/user-seed-fixtures'

describe('E2E Profile Show Controller', () => {
  beforeEach(() => resetSuite())

  describe('GET /profile', () => {
    it('must return the profile of the authenticated user', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/profile')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.email).toBe(user.email)
      expect(response.body.name).toBe(user.name)
    })

    it('must return the profile of the active account after switching accounts', async () => {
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

      // After the two sign-ins, activeAccountId points to the second account.
      const cookiesTwoAccounts = mergeSetCookies([
        firstSignIn.headers['set-cookie'],
        secondSignIn.headers['set-cookie'],
      ])

      const secondProfile = await supertest(kernel.server)
        .get('/profile')
        .set('Cookie', cookiesTwoAccounts)

      expect(secondProfile.statusCode).toBe(200)
      expect(secondProfile.body.email).toBe(second.user.email)

      const switchResponse = await supertest(kernel.server)
        .post('/authentication/switch-account')
        .set('Cookie', cookiesTwoAccounts)
        .send({ accountId: first.user._id })

      expect(switchResponse.statusCode).toBe(200)
      expect(switchResponse.body.activeAccountId).toBe(first.user._id)

      // After the switch, activeAccountId moves to the first account.
      const cookiesAfterSwitch = mergeSetCookies([
        firstSignIn.headers['set-cookie'],
        secondSignIn.headers['set-cookie'],
        switchResponse.headers['set-cookie'],
      ])

      const firstProfile = await supertest(kernel.server)
        .get('/profile')
        .set('Cookie', cookiesAfterSwitch)

      expect(firstProfile.statusCode).toBe(200)
      expect(firstProfile.body.email).toBe(first.user.email)
    })
  })
})

describe('E2E Profile Show refusals', () => {
  beforeEach(() => resetSuite())

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server).get('/profile')

    expect(response.statusCode).toBe(401)
  })
})

describe('E2E Profile Show shape and scope', () => {
  beforeEach(async () => {
    await resetSuite(stores.validationTokens)
    await resetRateLimit('recovery-validate-code')
  })

  it('answers the profile without the password hash, with capabilities and groups', async () => {
    const { cookies, user } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .get('/profile')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    expect(response.body._id).toBe(user._id)
    expect(Array.isArray(response.body.capabilities)).toBe(true)
    expect(Array.isArray(response.body.groupIds)).toBe(true)
    expect(response.body).toHaveProperty('sessionVersion')
    expect(response.body).toHaveProperty('notificationsEnabled')
    expect(response.body).not.toHaveProperty('password')
    expect(response.text).not.toMatch(/\$2[aby]\$/)
  })

  it('answers 403 SESSION_SCOPE_FORBIDDEN to a recovery session', async () => {
    const { user } = await seedUserWithPassword({
      email: 'recupera@example.com',
    })
    await seedRecoveryToken(String(user._id), '123456')
    const validated = await supertest(kernel.server)
      .post('/authentication/recovery/validate-code')
      .send({ code: '123456', email: 'recupera@example.com' })
    expect(validated.statusCode).toBe(200)

    const response = await supertest(kernel.server)
      .get('/profile')
      .set('Cookie', normalizeSetCookie(validated.headers['set-cookie']))

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('SESSION_SCOPE_FORBIDDEN')
  })
})
