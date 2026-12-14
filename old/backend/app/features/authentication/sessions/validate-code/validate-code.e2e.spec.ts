import { TOKEN_STATUS, USER_STATUS } from '@lowcodejs/shared'
import bcrypt from 'bcryptjs'
import { DateTime } from 'luxon'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { normalizeSetCookie } from '#tests/cookie-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { resetRateLimit } from '#tests/rate-limit-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  seedRecoveryToken,
  seedUserWithPassword,
} from '#tests/user-seed-fixtures'

describe('E2E Validate Code Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.validationTokens)
    // The recovery quotas live in Redis and last the whole window: without
    // resetting, the guesses of one test block the next.
    await resetRateLimit('recovery-validate-code')
    await resetRateLimit('recovery-code-attempt')
  })

  describe('POST /authentication/recovery/validate-code', () => {
    it('must validate the code successfully', async () => {
      const { user } = await seedUserWithPassword()

      await seedRecoveryToken(user._id, '123456')

      const response = await supertest(kernel.server)
        .post('/authentication/recovery/validate-code')
        .send({
          code: '123456',
          // The validator requires the e-mail: without scoping the code to the
          // requester, any live code would authenticate any account.
          email: 'test@example.com',
        })

      expect(response.statusCode).toBe(200)
    })

    it('expires a code older than its 10-minute lifetime (410)', async () => {
      const { user } = await seedUserWithPassword()
      await seedRecoveryToken(user._id, '123456')
      await stores.validationTokens.collection().updateOne(
        { user: user._id },
        {
          $set: {
            createdAt: DateTime.now().minus({ minutes: 11 }).toJSDate(),
          },
        },
      )

      const response = await supertest(kernel.server)
        .post('/authentication/recovery/validate-code')
        .send({ code: '123456', email: 'test@example.com' })

      expect(response.statusCode).toBe(410)
      expect(response.body.code).toBe('VALIDATION_TOKEN_EXPIRED')
    })

    it('the issued session does not open the rest of the application', async () => {
      const { user } = await seedUserWithPassword({
        email: 'escopo@example.com',
      })

      await seedRecoveryToken(user._id, '123456')

      const validated = await supertest(kernel.server)
        .post('/authentication/recovery/validate-code')
        .send({ code: '123456', email: user.email })

      expect(validated.statusCode).toBe(200)

      const cookies = normalizeSetCookie(validated.headers['set-cookie'])

      // Getting the recovery code right proves access to the inbox, and
      // not knowledge of the password. While the pair came out without a scope, it was worth
      // 24 hours of access to the whole account.
      const profile = await supertest(kernel.server)
        .get('/profile')
        .set('Cookie', cookies)

      expect(profile.statusCode).toBe(403)
      expect(profile.body.code).toBe('SESSION_SCOPE_FORBIDDEN')

      // And the renewal does not wash the scope: the new pair is born from the
      // presented refresh, which is also a recovery one.
      const refreshed = await supertest(kernel.server)
        .post('/authentication/refresh-token')
        .set('Cookie', cookies)

      expect(refreshed.statusCode).toBe(204)

      const refreshedCookies = normalizeSetCookie(
        refreshed.headers['set-cookie'],
      )

      const profileAfterRefresh = await supertest(kernel.server)
        .get('/profile')
        .set('Cookie', refreshedCookies)

      expect(profileAfterRefresh.statusCode).toBe(403)
      expect(profileAfterRefresh.body.code).toBe('SESSION_SCOPE_FORBIDDEN')
    })

    it('must not authenticate a user sent to the trash after asking for the code', async () => {
      const { user } = await seedUserWithPassword()

      await seedRecoveryToken(user._id, '123456')

      // The token keeps a snapshot of the user: without re-reading, a later trash
      // did not prevent the session.
      await stores.users
        .collection()
        .updateOne(
          { _id: user._id },
          { $set: { trashed: true, trashedAt: new Date() } },
        )

      const response = await supertest(kernel.server)
        .post('/authentication/recovery/validate-code')
        .send({ code: '123456', email: 'test@example.com' })

      // The response is the same as for a non-existent code since the owner became
      // a database filter: telling "account in the trash" from "wrong code"
      // confirmed the account's existence to whoever only has the e-mail.
      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('VALIDATION_TOKEN_NOT_FOUND')
      expect(response.headers['set-cookie']).toBeUndefined()
    })

    it('an inactive account does not get a session through recovery', async () => {
      // sign-in e refresh recusam INACTIVE; a recuperacao emitia a sessao.
      const { user } = await seedUserWithPassword({
        email: `inativo-${Date.now()}@example.com`,
        name: 'Inativo',
        status: USER_STATUS.INACTIVE,
      })
      await seedRecoveryToken(user._id, '654321')

      const response = await supertest(kernel.server)
        .post('/authentication/recovery/validate-code')
        .send({ code: '654321', email: user.email })

      expect(response.statusCode).toBe(401)
      expect(response.body.code).toBe('USER_INACTIVE')
      expect(response.headers['set-cookie']).toBeUndefined()
    })

    it('does not accept a live code issued for another account', async () => {
      const hashedPassword = await bcrypt.hash('senha123', 10)

      const group = await stores.userGroups.create({
        name: 'Owner',
        slug: 'owner',
        permissions: [],
      })

      const victim = await stores.users.create({
        name: 'Vitima',
        email: 'vitima@example.com',
        password: hashedPassword,
        status: USER_STATUS.ACTIVE,
        group: group._id,
      })

      await stores.users.create({
        name: 'Atacante',
        email: 'atacante@example.com',
        password: hashedPassword,
        status: USER_STATUS.ACTIVE,
        group: group._id,
      })

      await seedRecoveryToken(victim._id, '654321')

      // The code is the victim's. While `findOne` was global, it matched
      // first and only afterwards the e-mail was compared — which did not return a
      // session, but confirmed that that guess was someone's code. Today the
      // owner is a filter, so the code simply does not exist for this account.
      const response = await supertest(kernel.server)
        .post('/authentication/recovery/validate-code')
        .send({ code: '654321', email: 'atacante@example.com' })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('VALIDATION_TOKEN_NOT_FOUND')
      expect(response.headers['set-cookie']).toBeUndefined()

      // And the victim's code stays valid for the victim: scoping cannot
      // have broken the legitimate flow.
      const legitimate = await supertest(kernel.server)
        .post('/authentication/recovery/validate-code')
        .send({ code: '654321', email: 'vitima@example.com' })

      expect(legitimate.statusCode).toBe(200)
    })

    it('two simultaneous validations of the same code: only one gets a session (S2)', async () => {
      // Reading the status and then marking VALIDATED let both pass; the
      // claim is atomic in the database.
      const { user } = await seedUserWithPassword()
      await seedRecoveryToken(user._id, '246810')

      const attempt = (): supertest.Test =>
        supertest(kernel.server)
          .post('/authentication/recovery/validate-code')
          .send({ code: '246810', email: user.email })

      const results = await Promise.all(
        Array.from({ length: 8 }, () => attempt()),
      )
      const won = results.filter((result) => result.statusCode === 200)

      expect(won).toHaveLength(1)
    })

    it('invalidates the current code after 5 wrong guesses', async () => {
      const { user } = await seedUserWithPassword({
        email: 'alvo@example.com',
      })

      await seedRecoveryToken(user._id, '111111')

      const guess = async (code: string): Promise<supertest.Response> =>
        supertest(kernel.server)
          .post('/authentication/recovery/validate-code')
          .send({ code, email: 'alvo@example.com' })

      for (let index = 0; index < 5; index++) {
        expect((await guess(`00000${index}`)).statusCode).toBe(404)
      }

      const exhausted = await guess('000009')
      expect(exhausted.statusCode).toBe(429)
      expect(exhausted.body.code).toBe('TOO_MANY_REQUESTS')

      // The right code also died: whoever blew the quota needs to ask for another.
      const correct = await guess('111111')
      expect(correct.statusCode).toBe(429)
      expect(correct.headers['set-cookie']).toBeUndefined()

      const stored = await stores.validationTokens
        .collection()
        .findOne({ code: stores.validationTokens.hashCode('111111') })
      expect(stored?.status).toBe(TOKEN_STATUS.EXPIRED)
    })

    it('the counter does not reset when a new code is requested', async () => {
      const { user } = await seedUserWithPassword({
        email: 'persistente@example.com',
      })

      const guess = async (code: string): Promise<supertest.Response> =>
        supertest(kernel.server)
          .post('/authentication/recovery/validate-code')
          .send({ code, email: 'persistente@example.com' })

      await seedRecoveryToken(user._id, '222222')

      for (let index = 0; index < 3; index++) {
        expect((await guess(`10000${index}`)).statusCode).toBe(404)
      }

      // New code, old count: a counter stored in the token document
      // would reset here, and brute force would only need one request every 5
      // guesses.
      await seedRecoveryToken(user._id, '333333')

      for (let index = 3; index < 5; index++) {
        expect((await guess(`10000${index}`)).statusCode).toBe(404)
      }

      expect((await guess('100009')).statusCode).toBe(429)
    })
  })
})

describe('E2E Validate Code answer and quotas', () => {
  beforeEach(async () => {
    await resetSuite(stores.validationTokens)
    await resetRateLimit('recovery-validate-code')
    await resetRateLimit('recovery-code-attempt')
  })

  it('answers the user without password nor sessionVersion', async () => {
    const { user } = await seedUserWithPassword()
    await seedRecoveryToken(user._id, '123456')

    const response = await supertest(kernel.server)
      .post('/authentication/recovery/validate-code')
      .send({ code: '123456', email: 'test@example.com' })

    expect(response.statusCode).toBe(200)
    expect(response.body.user).not.toHaveProperty('password')
    expect(response.body.user).not.toHaveProperty('sessionVersion')
  })

  it('answers 422 VALIDATION_ERROR for an empty body', async () => {
    const response = await supertest(kernel.server)
      .post('/authentication/recovery/validate-code')
      .send({})

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers the 11th error for the same e-mail with 429', async () => {
    const email = `rlval-${Date.now()}@example.com`
    for (let attempt = 0; attempt < 10; attempt++) {
      const response = await supertest(kernel.server)
        .post('/authentication/recovery/validate-code')
        .send({ email, code: '12345678' })
      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('VALIDATION_TOKEN_NOT_FOUND')
    }

    const blocked = await supertest(kernel.server)
      .post('/authentication/recovery/validate-code')
      .send({ email, code: '12345678' })

    expect(blocked.statusCode).toBe(429)
    expect(blocked.body.code).toBe('TOO_MANY_REQUESTS')
  })

  it('keeps the code of an inactive account unspent', async () => {
    const { user } = await seedUserWithPassword({
      email: `inativa-${Date.now()}@example.com`,
      status: USER_STATUS.INACTIVE,
    })
    await seedRecoveryToken(user._id, '654321')

    const first = await supertest(kernel.server)
      .post('/authentication/recovery/validate-code')
      .send({ code: '654321', email: user.email })
    const again = await supertest(kernel.server)
      .post('/authentication/recovery/validate-code')
      .send({ code: '654321', email: user.email })

    expect(first.statusCode).toBe(401)
    expect(again.statusCode).toBe(401)
    expect(again.body.code).toBe('USER_INACTIVE')
    const stored = await stores.validationTokens
      .collection()
      .findOne({ code: stores.validationTokens.hashCode('654321') })
    expect(stored?.status).toBe(TOKEN_STATUS.REQUESTED)
  })

  it('has no public magic link route left', async () => {
    const response = await supertest(kernel.server)
      .get('/authentication/magic-link')
      .query({ code: 'qualquer' })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROUTE_NOT_FOUND')
  })
})
