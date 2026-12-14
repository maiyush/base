import { createSign } from 'node:crypto'

import supertest from 'supertest'
import { describe, expect, it } from 'vitest'

import { Origins } from '#core/origin'
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from '#services/session/session.service'
import { Env } from '#start/env'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { cookieValue, normalizeSetCookie } from '#tests/cookie-fixtures'
import { expectErrorEnvelope } from '#tests/error-envelope-fixtures'

/**
 * What the kernel registers once for every route, without an owning middleware
 * (`architecture.md` §8): the session cookie, CORS and the security
 * headers.
 */

/**
 * The session cookie: it is where the JWT lives, so it is born `HttpOnly`
 * (the page's JavaScript does not read it), with `Path=/` and `SameSite`. Outside production
 * there is no `Secure`, and the browser refuses `SameSite=None` without it: here it is `Lax`.
 */
describe('Session cookie', () => {
  function cookieNamed(cookies: string[], name: string): string {
    const found = cookies.find((cookie) => cookie.startsWith(`${name}=`))
    expect(found).toBeDefined()
    return String(found)
  }

  it('sign-in writes access and refresh HttpOnly, Path=/ and SameSite=Lax', async () => {
    const { user } = await createAuthenticatedUser({
      email: 'cookie@lowcodejs.test',
    })

    const response = await supertest(kernel.server)
      .post('/authentication/sign-in')
      .send({ email: user.email, password: 'password123' })

    // A 2xx without a body is a 204 (`backend.md` §4.5).
    expect(response.statusCode).toBe(204)
    const cookies = normalizeSetCookie(response.headers['set-cookie'])
    for (const name of [ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE]) {
      const cookie = cookieNamed(cookies, name)
      expect(cookie).toMatch(/HttpOnly/i)
      expect(cookie).toMatch(/Path=\//)
      expect(cookie).toMatch(/SameSite=Lax/i)
    }
    // Cookie lifetime (X-02, B-HOOK-039): the access one lives shorter than the
    // refresh one, and both say how long.
    const maxAge = (name: string): number =>
      Number(/Max-Age=(\d+)/.exec(cookieNamed(cookies, name))?.[1] ?? 0)
    expect(maxAge(ACCESS_TOKEN_COOKIE)).toBeGreaterThan(0)
    expect(maxAge(ACCESS_TOKEN_COOKIE)).toBeLessThan(
      maxAge(REFRESH_TOKEN_COOKIE),
    )
  })

  it('sign-out deletes the access cookie', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .post('/authentication/sign-out')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    const cleared = cookieNamed(
      normalizeSetCookie(response.headers['set-cookie']),
      ACCESS_TOKEN_COOKIE,
    )
    expect(cleared).toMatch(/Expires=Thu, 01 Jan 1970|Max-Age=0/i)
  })
})

/**
 * Kernel CORS (`@fastify/cors`): the frontend origin gets the headers
 * with credentials; an outside origin is left without them, and the browser does not read the
 * response. Without `Origin` (curl, app) it passes: what blocks a session is the guard.
 */
describe('CORS', () => {
  it('the frontend origin preflight allows credentials and the house headers', async () => {
    const response = await supertest(kernel.server)
      .options('/tables/paginated')
      .set('Origin', Origins.clientUrl())
      .set('Access-Control-Request-Method', 'PUT')
      .set('Access-Control-Request-Headers', 'content-type,x-workspace')

    expect(response.statusCode).toBe(200)
    expect(response.headers['access-control-allow-origin']).toBe(
      Origins.clientUrl(),
    )
    expect(response.headers['access-control-allow-credentials']).toBe('true')
    expect(
      String(response.headers['access-control-allow-headers']).toLowerCase(),
    ).toContain('x-workspace')
    expect(response.headers['access-control-max-age']).toBe('600')
  })

  it('an outside origin is left without the CORS headers', async () => {
    const response = await supertest(kernel.server)
      .options('/tables/paginated')
      .set('Origin', 'https://evil.example')
      .set('Access-Control-Request-Method', 'PUT')

    expect(response.headers['access-control-allow-origin']).toBeUndefined()
  })

  it('exposes ETag and Content-Disposition to the frontend JavaScript', async () => {
    const response = await supertest(kernel.server)
      .get('/health-check')
      .set('Origin', Origins.clientUrl())

    expect(String(response.headers['access-control-expose-headers'])).toContain(
      'ETag',
    )
    expect(String(response.headers['access-control-expose-headers'])).toContain(
      'Content-Disposition',
    )
  })

  it('does not offer Authorization or Cookie, nor expose Set-Cookie', async () => {
    // The session travels as an httpOnly cookie the browser attaches by
    // itself; the agent's Bearer comes from a server (MCP), with no Origin.
    const preflight = await supertest(kernel.server)
      .options('/tables/paginated')
      .set('Origin', Origins.clientUrl())
      .set('Access-Control-Request-Method', 'GET')

    const allowed = String(
      preflight.headers['access-control-allow-headers'],
    ).toLowerCase()
    expect(allowed).not.toContain('authorization')
    expect(allowed).not.toContain('cookie')

    const response = await supertest(kernel.server)
      .get('/health-check')
      .set('Origin', Origins.clientUrl())
    expect(
      String(response.headers['access-control-expose-headers']).toLowerCase(),
    ).not.toContain('set-cookie')
  })
})

/**
 * The API sent no security header at all.
 *
 * The chosen route is one that does not exist on purpose: the header must apply
 * to every response, including the error one, and not only to the happy routes.
 */
describe('security headers', () => {
  it('sends nosniff, DENY and referrer-policy on any response', async () => {
    const response = await supertest(kernel.server).get('/rota-que-nao-existe')

    expect(response.status).toBe(404)
    expect(response.headers['x-content-type-options']).toBe('nosniff')
    expect(response.headers['x-frame-options']).toBe('DENY')
    expect(response.headers['referrer-policy']).toBeDefined()
  })

  it('does not send HSTS outside production', async () => {
    const response = await supertest(kernel.server).get('/rota-que-nao-existe')

    expect(response.headers['strict-transport-security']).toBeUndefined()
  })

  /**
   * Fastify's default is `0`, with no limit for receiving the whole request:
   * an installation exposed without a proxy in front held a slow connection forever.
   */
  it('the server has a ceiling for receiving the request', () => {
    expect(kernel.server.requestTimeout).toBeGreaterThan(0)
  })

  it('does not send CSP: the document policy is served by the frontend', async () => {
    const response = await supertest(kernel.server).get('/rota-que-nao-existe')

    expect(response.headers['content-security-policy']).toBeUndefined()
  })
})

/**
 * The error envelope and the content-type in the API suite (X-05): every error goes out
 * as `{ message, status, code, errors? }`, without a stack or a driver name;
 * empty or malformed JSON is 400, a type no route reads is 415, a body above
 * the ceiling is 413; a nonexistent route or wrong method is 404 ROUTE_NOT_FOUND; a
 * malformed id is 422 with the field and a duplicate is 409.
 */
describe('error envelope and content-type', () => {
  function post(
    cookies: string[],
    contentType: string,
    body: string | Buffer,
  ): supertest.Test {
    return supertest(kernel.server)
      .post('/tables')
      .set('Cookie', cookies)
      .set('Content-Type', contentType)
      .send(body)
  }

  it('empty or malformed JSON 400, a type nobody reads 415, octet-stream 422, large body 413', async () => {
    const { cookies } = await createAuthenticatedUser()

    const cases: Array<[string, supertest.Response, number]> = [
      ['json vazio', await post(cookies, 'application/json', ''), 400],
      ['json malformado', await post(cookies, 'application/json', '{a'), 400],
      ['text/xml', await post(cookies, 'text/xml', '<a/>'), 415],
      [
        'form-urlencoded',
        await post(cookies, 'application/x-www-form-urlencoded', 'name=x'),
        415,
      ],
      ['text/plain', await post(cookies, 'text/plain', 'abc'), 415],
      [
        'octet-stream',
        await post(
          cookies,
          'application/octet-stream',
          Buffer.from('{"name":"x"}'),
        ),
        422,
      ],
      [
        'corpo grande',
        await post(
          cookies,
          'application/json',
          JSON.stringify({
            name: 'x',
            description: 'a'.repeat(2 * 1024 * 1024),
          }),
        ),
        413,
      ],
    ]

    for (const [where, response, status] of cases) {
      expect(response.statusCode, where).toBe(status)
      expectErrorEnvelope(response, where)
    }
  })

  it('nonexistent route and wrong method 404 ROUTE_NOT_FOUND; malformed id 422 with the field; duplicate 409', async () => {
    const { cookies } = await createAuthenticatedUser()
    const taken = await createAuthenticatedUserInGroup({
      groupSlug: 'envelope-dup',
      groupName: 'Dup',
      permissionSlugs: [],
      email: 'envelope-dup@lowcodejs.test',
    })

    const missing = await supertest(kernel.server).get('/rota-que-nao-existe')
    const wrongMethod = await supertest(kernel.server).delete('/health-check')
    const malformed = await supertest(kernel.server)
      .get('/users/abc')
      .set('Cookie', cookies)
    const duplicated = await supertest(kernel.server)
      .post('/users')
      .set('Cookie', cookies)
      .send({
        name: 'Dup',
        email: taken.user.email,
        password: 'Senha@Forte123',
        group: taken.groupId,
      })

    for (const response of [missing, wrongMethod]) {
      expect(`${response.statusCode} ${response.body.code}`).toBe(
        '404 ROUTE_NOT_FOUND',
      )
      expectErrorEnvelope(response, 'rota')
    }
    expect(`${malformed.statusCode} ${malformed.body.code}`).toBe(
      '422 VALIDATION_ERROR',
    )
    expect(malformed.body.errors._id).toBeTruthy()
    expectErrorEnvelope(malformed, 'id malformado')
    expect(duplicated.statusCode).toBe(409)
    expectErrorEnvelope(duplicated, 'duplicidade')
  })
})

/**
 * Authenticated responses are never stored by a shared cache (`backend.md`
 * §5.7 item 8, cache deception): every response of a request with a session
 * goes out `private, no-store`.
 */
describe('Cache-Control of the authenticated response', () => {
  it('marks private, no-store on a read with a session, even on 401', async () => {
    const { cookies } = await createAuthenticatedUser()

    const ok = await supertest(kernel.server)
      .get('/profile')
      .set('Cookie', cookies)
    const refused = await supertest(kernel.server)
      .get('/profile')
      .set('Cookie', [`${ACCESS_TOKEN_COOKIE}=lixo`])

    expect(ok.statusCode).toBe(200)
    expect(ok.headers['cache-control']).toBe('private, no-store')
    expect(refused.statusCode).toBe(401)
    expect(refused.headers['cache-control']).toBe('private, no-store')
  })
})

/**
 * The verification pins `iss` and `aud` and requires `exp` (`backend-fastify.md`
 * §13 item 5): a token signed with the right key but for another issuer or
 * audience is not a session, and a refresh token shown as the access one is 401.
 */
describe('JWT claim binding', () => {
  function signedWith(claims: Record<string, unknown>): string {
    const head = [
      Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString(
        'base64url',
      ),
      Buffer.from(JSON.stringify(claims)).toString('base64url'),
    ].join('.')
    const signature = createSign('RSA-SHA256')
      .update(head)
      .sign(Buffer.from(Env.JWT_PRIVATE_KEY, 'base64'))
      .toString('base64url')
    return `${head}.${signature}`
  }

  async function profileWith(token: string): Promise<number> {
    const response = await supertest(kernel.server)
      .get('/profile')
      .set('Cookie', [`${ACCESS_TOKEN_COOKIE}=${token}`])
    return response.statusCode
  }

  it('refuses a token of the right key without the issuer and audience, or with other ones', async () => {
    const { user } = await createAuthenticatedUser({
      email: 'jwt-claims@lowcodejs.test',
    })
    const signIn = await supertest(kernel.server)
      .post('/authentication/sign-in')
      .send({ email: user.email, password: 'password123' })
    const access = cookieValue(
      normalizeSetCookie(signIn.headers['set-cookie']),
      ACCESS_TOKEN_COOKIE,
    )
    const payload = access.split('.')[1] ?? ''
    const claims: Record<string, unknown> = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    )

    // Control: the same claims, signed again with the real key, are a session.
    expect(await profileWith(signedWith(claims))).toBe(200)
    expect(
      await profileWith(signedWith({ ...claims, iss: 'outro', aud: 'outro' })),
    ).toBe(401)
    expect(await profileWith(signedWith({ ...claims, iss: undefined }))).toBe(
      401,
    )
    expect(await profileWith(signedWith({ ...claims, aud: undefined }))).toBe(
      401,
    )
    expect(await profileWith(signedWith({ ...claims, exp: undefined }))).toBe(
      401,
    )
  })

  it('refuses a refresh token presented as the access one', async () => {
    const { user } = await createAuthenticatedUser({
      email: 'jwt-refresh@lowcodejs.test',
    })
    const signIn = await supertest(kernel.server)
      .post('/authentication/sign-in')
      .send({ email: user.email, password: 'password123' })
    const refresh = cookieValue(
      normalizeSetCookie(signIn.headers['set-cookie']),
      REFRESH_TOKEN_COOKIE,
    )

    expect(await profileWith(refresh)).toBe(401)
  })
})
