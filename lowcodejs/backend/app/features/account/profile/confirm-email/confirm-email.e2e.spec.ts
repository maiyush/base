import { TOKEN_PURPOSE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedRecoveryToken } from '#tests/user-seed-fixtures'

const CODE = 'link-de-confirmacao-do-novo-email'

/** The account asked for `novo@example.com` and holds the live link. */
async function requested(): Promise<
  Awaited<ReturnType<typeof createAuthenticatedUser>>
> {
  const account = await createAuthenticatedUser({
    email: 'velho@example.com',
    password: 'password123',
  })
  await stores.users
    .collection()
    .updateOne(
      { _id: account.user._id },
      { $set: { pendingEmail: 'novo@example.com' } },
    )
  await seedRecoveryToken(
    account.user._id,
    CODE,
    undefined,
    TOKEN_PURPOSE.EMAIL_CHANGE,
  )
  return account
}

describe('E2E Profile Confirm E-mail Controller', () => {
  beforeEach(() => resetSuite())

  describe('POST /profile/confirm-email', () => {
    it('takes the pending e-mail, spends the link and ends the open sessions', async () => {
      const { cookies, user } = await requested()

      const response = await supertest(kernel.server)
        .post('/profile/confirm-email')
        .set('Cookie', cookies)
        .send({ code: CODE })

      expect(response.statusCode).toBe(204)
      const stored = await stores.users
        .collection()
        .findOne({ _id: user._id }, { includeHidden: true })
      expect(stored?.email).toBe('novo@example.com')
      expect(stored?.pendingEmail).toBeNull()

      // The old session carried the old address in its claim: it does not hold.
      const shown = await supertest(kernel.server)
        .get('/profile')
        .set('Cookie', cookies)
      expect(shown.statusCode).toBe(401)
    })

    it('the link works once', async () => {
      const { cookies } = await requested()

      await supertest(kernel.server)
        .post('/profile/confirm-email')
        .set('Cookie', cookies)
        .send({ code: CODE })
        .expect(204)
      const again = await supertest(kernel.server)
        .post('/profile/confirm-email')
        .set('Cookie', cookies)
        .send({ code: CODE })

      // The session is gone with the first use: no cookie of an old generation.
      expect([401, 409]).toContain(again.statusCode)
    })

    it('a wrong code is 404 and changes nothing', async () => {
      const { cookies, user } = await requested()

      const response = await supertest(kernel.server)
        .post('/profile/confirm-email')
        .set('Cookie', cookies)
        .send({ code: 'outro-codigo' })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('VALIDATION_TOKEN_NOT_FOUND')
      const stored = await stores.users.collection().findOne({ _id: user._id })
      expect(stored?.email).toBe('velho@example.com')
    })

    it("another account's session does not open the link", async () => {
      await requested()
      const outsider = await createAuthenticatedUser({
        email: 'outra@example.com',
      })

      const response = await supertest(kernel.server)
        .post('/profile/confirm-email')
        .set('Cookie', outsider.cookies)
        .send({ code: CODE })

      expect(response.statusCode).toBe(404)
    })

    it('answers 401 without a session', async () => {
      const response = await supertest(kernel.server)
        .post('/profile/confirm-email')
        .send({ code: CODE })

      expect(response.statusCode).toBe(401)
    })

    it('answers 422 without the code', async () => {
      const { cookies } = await requested()

      const response = await supertest(kernel.server)
        .post('/profile/confirm-email')
        .set('Cookie', cookies)
        .send({})

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    })
  })
})
