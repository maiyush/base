import { TOKEN_STATUS } from '@lowcodejs/shared'
import { DateTime } from 'luxon'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { mergeSetCookies } from '#tests/cookie-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { resetRateLimit } from '#tests/rate-limit-fixtures'
import { stores } from '#tests/stores-fixtures'
import { openRecoverySession } from '#tests/user-seed-fixtures'

describe('E2E Reset Password Controller', () => {
  beforeEach(() => resetSuite(stores.validationTokens))

  describe('PUT /authentication/recovery/update-password', () => {
    it('must update the password successfully', async () => {
      const cookies = await openRecoverySession('recuperando@example.com')

      const response = await supertest(kernel.server)
        .put('/authentication/recovery/update-password')
        .set('Cookie', cookies)
        .send({
          password: 'S3nha@123A',
        })

      expect(response.statusCode).toBe(204)

      // The validated code is spent by the change: it authorizes one, and not the 24h
      // of the access token.
      const stored = await stores.validationTokens
        .collection()
        .findOne({ code: stores.validationTokens.hashCode('123456') })
      expect(stored?.status).toBe(TOKEN_STATUS.EXPIRED)
    })

    it('a recovery session is not worth more than the code that issued it', async () => {
      const cookies = await openRecoverySession('esquecida@example.com')

      // The code lives ten minutes; the session access token, 24 hours. Without
      // checking the validated code, a cookie forgotten in a borrowed
      // browser changed the password the next day.
      // Through the raw collection: the store's `updateOne` re-stamps `updatedAt` on
      // each write, and the rollback would be undone right away.
      await stores.validationTokens
        .collection()
        .raw()
        .updateOne(
          { code: stores.validationTokens.hashCode('123456') },
          {
            $set: {
              updatedAt: DateTime.now().minus({ minutes: 11 }).toJSDate(),
            },
          },
        )

      const response = await supertest(kernel.server)
        .put('/authentication/recovery/update-password')
        .set('Cookie', cookies)
        .send({ password: 'S3nha@123A' })

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('RECOVERY_CODE_NOT_VALIDATED')
    })

    it('a normal use session does not change the password', async () => {
      // Without a session scope, any authenticated session changed the password of its
      // own account without presenting any proof of possession: a browser
      // left open was enough to take over the account for good. Whoever is logged in
      // changes the password through the profile, where the current password is required.
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .put('/authentication/recovery/update-password')
        .set('Cookie', cookies)
        .send({
          password: 'S3nha@123A',
        })

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('SESSION_SCOPE_FORBIDDEN')
    })
  })
})

describe('E2E Reset Password refusals', () => {
  beforeEach(() => resetSuite(stores.validationTokens))

  it('answers 422 VALIDATION_ERROR for a weak password and keeps the old one', async () => {
    const cookies = await openRecoverySession('fraca@example.com')
    const before = await stores.users
      .collection()
      .findOne({ email: 'fraca@example.com' })

    const response = await supertest(kernel.server)
      .put('/authentication/recovery/update-password')
      .set('Cookie', cookies)
      .send({ password: '123' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('password')
    const after = await stores.users
      .collection()
      .findOne({ email: 'fraca@example.com' })
    expect(after?.password).toBe(before?.password)
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server)
      .put('/authentication/recovery/update-password')
      .send({ password: 'S3nha@123A' })

    expect(response.statusCode).toBe(401)
  })
})

describe('E2E Recovery session scope', () => {
  beforeEach(async () => {
    await resetSuite(stores.validationTokens)
    await resetRateLimit('recovery-validate-code')
    await resetRateLimit('sign-in-ip')
    await resetRateLimit('sign-in-account')
  })

  it('answers 403 SESSION_SCOPE_FORBIDDEN on the account routes, also after a refresh', async () => {
    const cookies = await openRecoverySession('escopo@example.com')
    // Each call starts supertest's own ephemeral server: created ahead of
    // time, it finds the server already closed.
    const calls: Array<() => supertest.Test> = [
      (): supertest.Test =>
        supertest(kernel.server)
          .put('/profile')
          .set('Cookie', cookies)
          .send({ name: 'x', email: 'escopo@example.com' }),
      (): supertest.Test =>
        supertest(kernel.server)
          .get('/authentication/accounts')
          .set('Cookie', cookies),
      (): supertest.Test =>
        supertest(kernel.server)
          .post('/authentication/switch-account')
          .set('Cookie', cookies)
          .send({ accountId: '507f1f77bcf86cd799439011' }),
    ]
    for (const call of calls) {
      const response = await call()
      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('SESSION_SCOPE_FORBIDDEN')
    }

    const refreshed = await supertest(kernel.server)
      .post('/authentication/refresh-token')
      .set('Cookie', cookies)
    expect(refreshed.statusCode).toBe(204)
    const renewed = mergeSetCookies([cookies, refreshed.headers['set-cookie']])
    const profile = await supertest(kernel.server)
      .get('/profile')
      .set('Cookie', renewed)
    const signOut = await supertest(kernel.server)
      .post('/authentication/sign-out')
      .set('Cookie', renewed)
      .send({})

    expect(profile.statusCode).toBe(403)
    expect(profile.body.code).toBe('SESSION_SCOPE_FORBIDDEN')
    expect(signOut.statusCode).toBe(403)
    expect(signOut.body.code).toBe('SESSION_SCOPE_FORBIDDEN')
  })

  it('answers 409 VALIDATION_TOKEN_ALREADY_USED to a second validation of the same code', async () => {
    await openRecoverySession('reuso@example.com')

    const again = await supertest(kernel.server)
      .post('/authentication/recovery/validate-code')
      .send({ code: '123456', email: 'reuso@example.com' })

    expect(again.statusCode).toBe(409)
    expect(again.body.code).toBe('VALIDATION_TOKEN_ALREADY_USED')
  })

  it('answers null, spends the session and swaps the password for good', async () => {
    const cookies = await openRecoverySession('troca@example.com')

    const changed = await supertest(kernel.server)
      .put('/authentication/recovery/update-password')
      .set('Cookie', cookies)
      .send({ password: 'Nova@Senha456' })
    const again = await supertest(kernel.server)
      .put('/authentication/recovery/update-password')
      .set('Cookie', cookies)
      .send({ password: 'Nova@Senha456' })
    const oldPassword = await supertest(kernel.server)
      .post('/authentication/sign-in')
      .send({ email: 'troca@example.com', password: 'senha123' })
    const newPassword = await supertest(kernel.server)
      .post('/authentication/sign-in')
      .send({ email: 'troca@example.com', password: 'Nova@Senha456' })

    expect(changed.statusCode).toBe(204)
    expect(changed.text).toBe('')
    expect([401, 403]).toContain(again.statusCode)
    expect(oldPassword.statusCode).toBe(401)
    expect(oldPassword.body.code).toBe('INVALID_CREDENTIALS')
    expect(newPassword.statusCode).toBe(204)
  })
})
