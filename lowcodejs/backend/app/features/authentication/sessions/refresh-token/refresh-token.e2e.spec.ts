import { USER_STATUS } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, openTwoAccounts } from '#tests/auth-fixtures'
import { cookieValue, normalizeSetCookie } from '#tests/cookie-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { ageRefreshFirstUse } from '#tests/rate-limit-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E Refresh Token Controller', () => {
  beforeEach(() => resetSuite())

  describe('POST /authentication/refresh-token', () => {
    it('must renew tokens successfully when both cookies are present', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/authentication/refresh-token')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(204)

      const responseCookies = normalizeSetCookie(response.headers['set-cookie'])

      expect(responseCookies.some((c) => c.includes('accessToken'))).toBe(true)
      expect(responseCookies.some((c) => c.includes('refreshToken'))).toBe(true)
    })

    it('must renew tokens sending only the refreshToken (expired access token scenario)', async () => {
      const { cookies } = await createAuthenticatedUser()
      const refreshOnly = cookies.filter((c) => c.startsWith('refreshToken'))

      expect(refreshOnly.length).toBeGreaterThan(0)

      const response = await supertest(kernel.server)
        .post('/authentication/refresh-token')
        .set('Cookie', refreshOnly)

      expect(response.statusCode).toBe(204)

      const responseCookies = normalizeSetCookie(response.headers['set-cookie'])

      expect(responseCookies.some((c) => c.includes('accessToken'))).toBe(true)
      expect(responseCookies.some((c) => c.includes('refreshToken'))).toBe(true)
    })

    it('must return 401 MISSING_REFRESH_TOKEN when no cookie is sent', async () => {
      const response = await supertest(kernel.server).post(
        '/authentication/refresh-token',
      )

      expect(response.statusCode).toBe(401)
      expect(response.body.code).toBe('MISSING_REFRESH_TOKEN')
    })

    it('must return 401 INVALID_REFRESH_TOKEN when the refreshToken cookie is invalid', async () => {
      const response = await supertest(kernel.server)
        .post('/authentication/refresh-token')
        .set('Cookie', ['refreshToken=invalid-token-value'])

      expect(response.statusCode).toBe(401)
      expect(response.body.code).toBe('INVALID_REFRESH_TOKEN')
    })

    it('rotates: the returned refresh differs from the presented one', async () => {
      const { user, cookies } = await createAuthenticatedUser()

      const original = cookieValue(cookies, 'refreshToken')
      expect(original).not.toBe('')

      const response = await supertest(kernel.server)
        .post('/authentication/refresh-token')
        .set('Cookie', `refreshToken=${original}; activeAccountId=${user._id}`)

      expect(response.statusCode).toBe(204)

      const rotated = cookieValue(
        normalizeSetCookie(response.headers['set-cookie']),
        'refreshToken',
      )

      // Without the `jti`, two refreshes of the same user issued in the same second
      // come out byte by byte equal (`iat` has second resolution) and
      // "rotating" changed nothing.
      expect(rotated).not.toBe(original)
    })

    it('reuse of the same refresh brings down the whole session family', async () => {
      const { user, cookies } = await createAuthenticatedUser()

      const original = cookieValue(cookies, 'refreshToken')
      const header = `refreshToken=${original}; activeAccountId=${user._id}`

      const first = await supertest(kernel.server)
        .post('/authentication/refresh-token')
        .set('Cookie', header)

      expect(first.statusCode).toBe(204)

      const rotated = cookieValue(
        normalizeSetCookie(first.headers['set-cookie']),
        'refreshToken',
      )

      // Outside the grace window. Inside it the second presentation is accepted
      // on purpose - two tabs renew together from the same 401 -, and a
      // stolen copy arrives precisely outside any renewal by the owner.
      await ageRefreshFirstUse(String(user._id))

      // The same token again: it is what a stolen copy would do.
      const replay = await supertest(kernel.server)
        .post('/authentication/refresh-token')
        .set('Cookie', header)

      expect(replay.statusCode).toBe(401)
      expect(replay.body.code).toBe('SESSION_REVOKED')

      // And the token the first exchange returned also died: there is no way to
      // know which of the two ends is the owner, so both fall.
      const afterRevocation = await supertest(kernel.server)
        .post('/authentication/refresh-token')
        .set('Cookie', `refreshToken=${rotated}; activeAccountId=${user._id}`)

      expect(afterRevocation.statusCode).toBe(401)
    })
  })
})

describe('E2E Refresh Token account state', () => {
  beforeEach(() => resetSuite())

  it('accepts the same refresh twice inside the grace window', async () => {
    const { user, cookies } = await createAuthenticatedUser()
    const header = `refreshToken=${cookieValue(cookies, 'refreshToken')}; activeAccountId=${user._id}`

    const first = await supertest(kernel.server)
      .post('/authentication/refresh-token')
      .set('Cookie', header)
    const second = await supertest(kernel.server)
      .post('/authentication/refresh-token')
      .set('Cookie', header)

    expect(first.statusCode).toBe(204)
    expect(first.text).toBe('')
    expect(second.statusCode).toBe(204)
  })

  it('clears the session cookies when a reuse revokes the family', async () => {
    const { user, cookies } = await createAuthenticatedUser()
    const header = `refreshToken=${cookieValue(cookies, 'refreshToken')}; activeAccountId=${user._id}`
    const first = await supertest(kernel.server)
      .post('/authentication/refresh-token')
      .set('Cookie', header)
    expect(first.statusCode).toBe(204)
    await ageRefreshFirstUse(String(user._id))

    const replay = await supertest(kernel.server)
      .post('/authentication/refresh-token')
      .set('Cookie', header)

    expect(replay.statusCode).toBe(401)
    const cleared = normalizeSetCookie(replay.headers['set-cookie'])
    for (const name of ['accessToken', 'refreshToken', 'activeAccountId']) {
      expect(cleared.some((cookie) => cookie.startsWith(`${name}=;`))).toBe(
        true,
      )
    }
  })

  it('answers 401 INVALID_REFRESH_TOKEN when the active account is someone else', async () => {
    const { first, second } = await openTwoAccounts()

    const response = await supertest(kernel.server)
      .post('/authentication/refresh-token')
      .set(
        'Cookie',
        `refreshToken=${cookieValue(first.cookies, 'refreshToken')}; activeAccountId=${second.user._id}`,
      )

    expect(response.statusCode).toBe(401)
    expect(response.body.code).toBe('INVALID_REFRESH_TOKEN')
  })

  it('answers 401 USER_INACTIVE for an account deactivated after the sign-in', async () => {
    const { user, cookies } = await createAuthenticatedUser()
    await stores.users
      .collection()
      .updateOne({ _id: user._id }, { $set: { status: USER_STATUS.INACTIVE } })

    const response = await supertest(kernel.server)
      .post('/authentication/refresh-token')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(401)
    expect(response.body.code).toBe('USER_INACTIVE')
  })

  it('answers 404 USER_NOT_FOUND for an account sent to the trash', async () => {
    const { user, cookies } = await createAuthenticatedUser()
    await stores.users
      .collection()
      .updateOne(
        { _id: user._id },
        { $set: { trashed: true, trashedAt: new Date() } },
      )

    const response = await supertest(kernel.server)
      .post('/authentication/refresh-token')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('USER_NOT_FOUND')
  })
})
