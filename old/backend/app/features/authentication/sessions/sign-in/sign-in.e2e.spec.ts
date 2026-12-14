import { USER_STATUS } from '@lowcodejs/shared'
import bcrypt from 'bcryptjs'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { mergeSetCookies, normalizeSetCookie } from '#tests/cookie-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { resetRateLimit } from '#tests/rate-limit-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedUserWithPassword } from '#tests/user-seed-fixtures'

async function createUser(
  email: string,
  name: string,
  password = 'S3nha@123A',
): Promise<{ email: string; password: string }> {
  const hashedPassword = await bcrypt.hash(password, 10)
  const existing = await stores.userGroups
    .collection()
    .findOne({ slug: 'master' })

  let groupId = String(existing?._id)
  if (!existing) {
    const group = await stores.userGroups.create({
      name: 'Master',
      slug: 'master',
      permissions: [],
    })
    groupId = group._id
  }

  await stores.users.create({
    name,
    email,
    password: hashedPassword,
    status: USER_STATUS.ACTIVE,
    group: groupId,
  })

  return { email, password }
}

/**
 * Reads the Max-Age (in seconds, RFC 6265) of a cookie's Set-Cookie.
 * Returns `null` when the cookie did not come or does not carry Max-Age.
 */
function maxAgeOf(cookies: string[], name: string): number | null {
  const header = cookies.find((cookie) => cookie.startsWith(`${name}=`))
  const match = header?.match(/Max-Age=(\d+)/i)
  if (!match) return null
  return Number(match[1])
}

describe('E2E Sign In Controller', () => {
  beforeEach(() => resetSuite())

  describe('POST /authentication/sign-in', () => {
    it('must return 200 and set cookies with valid credentials', async () => {
      await seedUserWithPassword({ password: 'S3nha@123A' })

      const response = await supertest(kernel.server)
        .post('/authentication/sign-in')
        .send({
          email: 'test@example.com',
          password: 'S3nha@123A',
        })

      expect(response.statusCode).toBe(204)
      expect(response.headers['set-cookie']).toBeDefined()

      const cookies = normalizeSetCookie(response.headers['set-cookie'])
      expect(cookies.some((c) => c.includes('accessToken'))).toBe(true)
      expect(cookies.some((c) => c.includes('refreshToken'))).toBe(true)

      // The Set-Cookie Max-Age is in SECONDS (RFC 6265). The values were already
      // multiplied by 1000 here, which gave ~2.7 years of access token and
      // ~19 years of refresh: the session never expired in the browser and a dead
      // session kept taking one of the two MAX_AUTH_ACCOUNTS slots.
      // Numeric comparison on purpose: `toContain('Max-Age=86400')` would also pass
      // with the bug's 86400000.
      // Access in minutes (TASKS 1.19); the long session is the refresh.
      expect(maxAgeOf(cookies, 'accessToken')).toBe(60 * 15) // 15 min
      expect(maxAgeOf(cookies, 'refreshToken')).toBe(60 * 60 * 24 * 7) // 7d
    })

    it('must return 401 when the user is in the trash', async () => {
      const trashed = await createUser('trashed@example.com', 'Trashed User')
      await stores.users
        .collection()
        .updateOne(
          { email: trashed.email },
          { trashed: true, trashedAt: new Date() },
        )

      const response = await supertest(kernel.server)
        .post('/authentication/sign-in')
        .send(trashed)

      expect(response.statusCode).toBe(401)
      expect(response.body.code).toBe('INVALID_CREDENTIALS')
      expect(response.headers['set-cookie']).toBeUndefined()
    })

    /**
     * "Usuario inativo" came out with any password, and confirmed that the e-mail
     * exists and is deactivated. Only whoever gets the password right finds out.
     */
    it('an inactive account only reveals itself to whoever gets the password right', async () => {
      const inactive = await createUser('inactive@example.com', 'Inactive')
      await stores.users
        .collection()
        .updateOne(
          { email: inactive.email },
          { $set: { status: USER_STATUS.INACTIVE } },
        )

      const wrong = await supertest(kernel.server)
        .post('/authentication/sign-in')
        .send({ email: inactive.email, password: 'Errada@123A' })
      expect(wrong.statusCode).toBe(401)
      expect(wrong.body.code).toBe('INVALID_CREDENTIALS')

      const right = await supertest(kernel.server)
        .post('/authentication/sign-in')
        .send(inactive)
      expect(right.statusCode).toBe(401)
      expect(right.body.code).toBe('USER_INACTIVE')
    })

    it('must keep two accounts authenticated simultaneously', async () => {
      const first = await createUser('first@example.com', 'First User')
      const second = await createUser('second@example.com', 'Second User')

      const firstResponse = await supertest(kernel.server)
        .post('/authentication/sign-in')
        .send(first)
      const secondResponse = await supertest(kernel.server)
        .post('/authentication/sign-in')
        .set('Cookie', mergeSetCookies([firstResponse.headers['set-cookie']]))
        .send(second)

      expect(firstResponse.statusCode).toBe(204)
      expect(secondResponse.statusCode).toBe(204)

      const accumulatedCookies = mergeSetCookies([
        firstResponse.headers['set-cookie'],
        secondResponse.headers['set-cookie'],
      ])

      const accountsResponse = await supertest(kernel.server)
        .get('/authentication/accounts')
        .set('Cookie', accumulatedCookies)

      expect(accountsResponse.statusCode).toBe(200)
      expect(accountsResponse.body.activeAccountId).toBeDefined()
      expect(accountsResponse.body.accounts).toHaveLength(2)
      expect(
        accountsResponse.body.accounts.map(
          (account: { email: string }) => account.email,
        ),
      ).toEqual(expect.arrayContaining([first.email, second.email]))
    })

    it('must answer 429 after 5 wrong attempts from the same ip+email', async () => {
      // A new e-mail on each run: the quota lives in Redis and survives between
      // suite runs.
      const email = `brute-${Date.now()}@example.com`
      await createUser(email, 'Brute Force Target')

      const attempt = async (): Promise<supertest.Response> =>
        supertest(kernel.server)
          .post('/authentication/sign-in')
          .send({ email, password: 'senha-errada' })

      for (let index = 0; index < 5; index++) {
        const response = await attempt()
        expect(response.statusCode).toBe(401)
      }

      const blocked = await attempt()

      expect(blocked.statusCode).toBe(429)
      expect(blocked.body.code).toBe('TOO_MANY_REQUESTS')
      expect(blocked.headers['retry-after']).toBeDefined()
      expect(blocked.headers['x-ratelimit-limit']).toBe('5')
      expect(blocked.headers['x-ratelimit-remaining']).toBe('0')
    })

    it('the account quota holds per e-mail: another e-mail from the same IP stays free', async () => {
      const stamp = Date.now()
      const target = `account-${stamp}@example.com`
      const other = `other-${stamp}@example.com`
      await createUser(target, 'Account Target')
      await createUser(other, 'Other Account')

      for (let index = 0; index < 5; index++) {
        await supertest(kernel.server)
          .post('/authentication/sign-in')
          .send({ email: target, password: 'senha-errada' })
      }

      const sameAccount = await supertest(kernel.server)
        .post('/authentication/sign-in')
        .send({ email: ` ${target.toUpperCase()} `, password: 'senha-errada' })
      const otherAccount = await supertest(kernel.server)
        .post('/authentication/sign-in')
        .send({ email: other, password: 'senha-errada' })

      expect(sameAccount.statusCode).toBe(429)
      expect(otherAccount.statusCode).toBe(401)
    })

    it('a cota do IP soma tentativas contra e-mails diferentes', async () => {
      // One IP testing a common password against thousands of accounts: each e-mail
      // fails only once, and what blocks is the IP bucket.
      try {
        const stamp = Date.now()
        for (let index = 0; index < 50; index++) {
          const response = await supertest(kernel.server)
            .post('/authentication/sign-in')
            .send({
              email: `spray-${stamp}-${index}@example.com`,
              password: 'x',
            })
          expect(response.statusCode).toBe(401)
        }

        const blocked = await supertest(kernel.server)
          .post('/authentication/sign-in')
          .send({ email: `spray-${stamp}-new@example.com`, password: 'x' })

        expect(blocked.statusCode).toBe(429)
        expect(blocked.body.code).toBe('TOO_MANY_REQUESTS')
      } finally {
        await resetRateLimit('sign-in-ip')
      }
    })

    it('does not spend quota when the credential is right (penalize)', async () => {
      const email = `penalize-${Date.now()}@example.com`
      const credentials = await createUser(email, 'Penalize User')

      // Ten right logins in a row: with per-attempt counting, the sixth would already
      // come back 429.
      for (let index = 0; index < 10; index++) {
        const response = await supertest(kernel.server)
          .post('/authentication/sign-in')
          .send(credentials)

        expect(response.statusCode).toBe(204)
      }
    })

    it('must block a third simultaneous account', async () => {
      const first = await createUser('first@example.com', 'First User')
      const second = await createUser('second@example.com', 'Second User')
      const third = await createUser('third@example.com', 'Third User')

      const firstResponse = await supertest(kernel.server)
        .post('/authentication/sign-in')
        .send(first)

      const secondResponse = await supertest(kernel.server)
        .post('/authentication/sign-in')
        .set('Cookie', mergeSetCookies([firstResponse.headers['set-cookie']]))
        .send(second)

      const accumulatedCookies = mergeSetCookies([
        firstResponse.headers['set-cookie'],
        secondResponse.headers['set-cookie'],
      ])

      const response = await supertest(kernel.server)
        .post('/authentication/sign-in')
        .set('Cookie', accumulatedCookies)
        .send(third)

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('MULTI_ACCOUNT_LIMIT_REACHED')
      // The refusal cannot come out with a valid token pair.
      expect(response.headers['set-cookie']).toBeUndefined()
    })
  })
})

describe('E2E Sign In refusals', () => {
  beforeEach(async () => {
    await resetSuite()
    await resetRateLimit('sign-in-ip')
    await resetRateLimit('sign-in-account')
  })

  it('answers 422 VALIDATION_ERROR naming the field', async () => {
    const response = await supertest(kernel.server)
      .post('/authentication/sign-in')
      .send({ email: 'nao-e-email', password: '' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('email')
  })

  // The language of the answer follows Accept-Language; status and code do
  // not change with it (`i18n.md` §3, §4).
  it.each([
    ['pt-BR', 'Requisição inválida', 'Digite um email válido'],
    ['es', 'Solicitud no válida', 'Escribe un correo válido'],
    ['en-US,en;q=0.9', 'Invalid request', 'Type a valid email'],
  ])(
    'answers the validation refusal in %s',
    async (language, message, field) => {
      const response = await supertest(kernel.server)
        .post('/authentication/sign-in')
        .set('Accept-Language', language)
        .send({ email: 'nao-e-email', password: 'S3nha@123A' })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
      expect(response.body.message).toBe(message)
      expect(response.body.errors.email).toBe(field)
    },
  )

  it.each([
    ['pt-BR', 'E-mail ou senha inválidos'],
    ['es', 'Correo o contraseña no válidos'],
    ['en', 'Invalid email or password'],
    ['fr', 'E-mail ou senha inválidos'],
  ])('answers the wrong password in %s', async (language, message) => {
    const response = await supertest(kernel.server)
      .post('/authentication/sign-in')
      .set('Accept-Language', language)
      .send({ email: 'ninguem@exemplo.com', password: 'S3nha@123A' })

    expect(response.statusCode).toBe(401)
    expect(response.body.code).toBe('INVALID_CREDENTIALS')
    expect(response.body.message).toBe(message)
  })
})

describe('E2E Sign In session cookies and quotas', () => {
  beforeEach(async () => {
    await resetSuite()
    await resetRateLimit('sign-in-ip')
    await resetRateLimit('sign-in-account')
  })

  it('answers 200 with no body and HttpOnly, Lax, path-wide session cookies', async () => {
    const { user } = await seedUserWithPassword({
      email: 'sessao@example.com',
      password: 'S3nha@123A',
    })

    const response = await supertest(kernel.server)
      .post('/authentication/sign-in')
      .send({ email: 'sessao@example.com', password: 'S3nha@123A' })

    expect(response.statusCode).toBe(204)
    expect(response.text).toBe('')
    expect(response.headers['strict-transport-security']).toBeUndefined()
    const cookies = normalizeSetCookie(response.headers['set-cookie'])
    expect(cookies.some((cookie) => cookie.startsWith('__Host-'))).toBe(false)
    for (const name of ['accessToken', 'refreshToken', 'activeAccountId']) {
      const cookie = cookies.find((item) => item.startsWith(`${name}=`)) ?? ''
      expect(cookie).not.toBe('')
      expect(cookie).toMatch(/HttpOnly/i)
      expect(cookie).toMatch(/Path=\//)
      expect(cookie).toMatch(/SameSite=Lax/i)
      expect(cookie).not.toMatch(/;\s*Secure/i)
    }
    const access = cookies.find((item) => item.startsWith('accessToken=')) ?? ''
    const token = access.slice('accessToken='.length).split(';')[0] ?? ''
    const payload: unknown = JSON.parse(
      Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'),
    )
    expect(payload).toMatchObject({
      sub: String(user._id),
      type: 'ACCESS',
      scope: 'FULL',
    })
  })

  it('answers a wrong password and an unknown e-mail with the same 401', async () => {
    await createUser('existe@example.com', 'Existe')

    const wrong = await supertest(kernel.server)
      .post('/authentication/sign-in')
      .send({ email: 'existe@example.com', password: 'Errada@123A' })
    const unknown = await supertest(kernel.server)
      .post('/authentication/sign-in')
      .send({ email: 'ninguem@example.com', password: 'Errada@123A' })

    expect(wrong.statusCode).toBe(401)
    expect(wrong.body.code).toBe('INVALID_CREDENTIALS')
    expect(unknown.statusCode).toBe(401)
    expect(unknown.body.code).toBe('INVALID_CREDENTIALS')
    expect(Object.keys(unknown.body.errors ?? {}).sort()).toEqual(
      Object.keys(wrong.body.errors ?? {}).sort(),
    )
  })

  it('ignores X-Forwarded-For in the quota key when no proxy is trusted', async () => {
    const email = `xff-${Date.now()}@example.com`
    const user = await createUser(email, 'Xff')
    for (let attempt = 0; attempt < 5; attempt++) {
      const response = await supertest(kernel.server)
        .post('/authentication/sign-in')
        .send({ email, password: 'Errada@123A' })
      expect(response.statusCode).toBe(401)
    }

    const response = await supertest(kernel.server)
      .post('/authentication/sign-in')
      .set('X-Forwarded-For', '203.0.113.77')
      .send(user)

    expect(response.statusCode).toBe(429)
    expect(response.body.code).toBe('TOO_MANY_REQUESTS')
  })

  it('does not spend the quota of the right password on MULTI_ACCOUNT_LIMIT_REACHED', async () => {
    const first = await createUser('um@example.com', 'Um')
    const second = await createUser('dois@example.com', 'Dois')
    const third = await createUser('tres@example.com', 'Tres')
    const one = await supertest(kernel.server)
      .post('/authentication/sign-in')
      .send(first)
    const two = await supertest(kernel.server)
      .post('/authentication/sign-in')
      .set('Cookie', mergeSetCookies([one.headers['set-cookie']]))
      .send(second)
    const jar = mergeSetCookies([
      one.headers['set-cookie'],
      two.headers['set-cookie'],
    ])

    for (let attempt = 0; attempt < 5; attempt++) {
      const refused = await supertest(kernel.server)
        .post('/authentication/sign-in')
        .set('Cookie', jar)
        .send(third)
      expect(refused.statusCode).toBe(409)
      expect(refused.body.code).toBe('MULTI_ACCOUNT_LIMIT_REACHED')
    }

    const clean = await supertest(kernel.server)
      .post('/authentication/sign-in')
      .send(third)

    expect(clean.statusCode).toBe(204)
  })

  it('answers 403 FORBIDDEN to a form body from an origin outside the allowlist', async () => {
    const response = await supertest(kernel.server)
      .post('/authentication/sign-in')
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .set('Origin', 'http://evil.test')
      .send('email=x%40example.com&password=y')

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('FORBIDDEN')
  })
})
