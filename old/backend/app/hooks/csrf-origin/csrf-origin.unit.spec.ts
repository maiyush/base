import fastifyCookie from '@fastify/cookie'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import CsrfOriginHookService from '#hooks/csrf-origin/csrf-origin.service'
import CookieService from '#services/cookie/cookie.service'
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from '#services/session/session.service'
import { fromContainer, provide } from '#tests/di-fixtures'
import {
  inRequest,
  type RequestShape,
  type Sent,
} from '#tests/fastify-fixtures'

const hook = fromContainer<CsrfOriginHookService>(CsrfOriginHookService)

const SESSION = { cookie: `${ACCESS_TOKEN_COOKIE}=token` }

/**
 * A browser sends the session cookie on its own, which is what a CSRF rides
 * on: a write must prove it came from an app page (`backend.md` §4.10).
 */
describe('csrf-origin hook', () => {
  const run = (shape: RequestShape): ReturnType<typeof inRequest> =>
    inRequest(
      shape,
      (request: FastifyRequest, reply: FastifyReply) =>
        new Promise<void>((resolve) => {
          const sent = hook().handle(request, reply, () => resolve())
          if (sent) resolve()
        }),
      async (app) => {
        await app.register(fastifyCookie)
      },
    )

  it('lets reads through without any proof', async () => {
    const { passed } = await run({
      method: 'GET',
      routeUrl: '/tables',
      headers: { ...SESSION, origin: 'https://evil.example' },
    })

    expect(passed).toBe(true)
  })

  it('lets a write from an allowed origin through', async () => {
    const { passed } = await run({
      method: 'POST',
      routeUrl: '/tables',
      headers: { ...SESSION, origin: 'http://localhost:5173' },
    })

    expect(passed).toBe(true)
  })

  it('refuses a write from another origin with 403', async () => {
    const { passed, sent } = await run({
      method: 'POST',
      routeUrl: '/tables',
      headers: { ...SESSION, origin: 'https://evil.example' },
    })

    expect(passed).toBe(false)
    expect(sent.status).toBe(403)
    expect(sent.body).toMatchObject({ code: 'FORBIDDEN' })
  })

  it('refuses a cookie write without origin and without fetch metadata', async () => {
    const { passed, sent } = await run({
      method: 'DELETE',
      routeUrl: '/tables/:slug',
      headers: SESSION,
    })

    expect(passed).toBe(false)
    expect(sent.status).toBe(403)
  })

  it.each(['same-origin', 'same-site'])(
    'lets a cookie write without origin through with Sec-Fetch-Site %s',
    async (site) => {
      const { passed } = await run({
        method: 'PATCH',
        routeUrl: '/tables/:slug',
        headers: { ...SESSION, 'sec-fetch-site': site },
      })

      expect(passed).toBe(true)
    },
  )

  it('refuses a cookie write marked cross-site', async () => {
    const { passed } = await run({
      method: 'PUT',
      routeUrl: '/tables/:slug',
      headers: { ...SESSION, 'sec-fetch-site': 'cross-site' },
    })

    expect(passed).toBe(false)
  })

  it('lets a write without cookie and without origin through (token clients)', async () => {
    const { passed } = await run({ method: 'POST', routeUrl: '/mcp' })

    expect(passed).toBe(true)
  })

  it('lets the SSR session renewal through without origin', async () => {
    const { passed } = await run({
      method: 'POST',
      routeUrl: '/authentication/refresh-token',
      headers: SESSION,
    })

    expect(passed).toBe(true)
  })
})

/**
 * The CSRF path with a foreign origin does not reach this hook in the real kernel --
 * the CORS registered before already refuses the origin --, so the 403 is only exercised
 * here, directly on the service. Cases of the `onRequest` that lived inline in
 * `start/kernel.ts`: the move to a service cannot change the response.
 */

/** Reads a cookie from the raw header, like the real service does. */
class CookieReader {
  read(request: FastifyRequest, name: string): string | undefined {
    const header = request.headers.cookie ?? ''
    const pair = header
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${name}=`))
    return pair?.slice(name.length + 1) || undefined
  }
}

describe('CsrfOriginHookService', () => {
  const hook = configureServiceTest({
    service: CsrfOriginHookService,
    mocks: [provide(CookieService, new CookieReader())],
  })

  async function run(
    shape: RequestShape,
  ): Promise<{ done: boolean; sent: Sent }> {
    let done = false
    const { sent } = await inRequest(shape, (request, reply) => {
      hook.handle(request, reply, () => {
        done = true
      })
    })
    return { done, sent }
  }

  it('refuses a multipart from an origin outside the allowlist with 403', async () => {
    const { done, sent } = await run({
      method: 'POST',
      headers: {
        'content-type': 'multipart/form-data; boundary=x',
        origin: 'https://evil.example',
      },
    })

    expect(done).toBe(false)
    expect(sent.status).toBe(403)
    expect(sent.body).toEqual({
      message: 'Origem não permitida',
      status: 403,
      code: 'FORBIDDEN',
    })
  })

  it('refuses form-urlencoded from an origin outside the allowlist', async () => {
    const { done, sent } = await run({
      method: 'PATCH',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        origin: 'https://evil.example',
      },
    })

    expect(done).toBe(false)
    expect(sent.status).toBe(403)
  })

  it('lets multipart from an allowed origin through', async () => {
    const { done, sent } = await run({
      method: 'POST',
      headers: {
        'content-type': 'multipart/form-data; boundary=x',
        origin: 'http://localhost:5173',
      },
    })

    expect(done).toBe(true)
    expect(sent.status).toBeNull()
  })

  it('lets through a multipart without Origin (a client that is not a browser)', async () => {
    const { done } = await run({
      method: 'POST',
      headers: { 'content-type': 'multipart/form-data; boundary=x' },
    })

    expect(done).toBe(true)
  })

  it('does not look at reads', async () => {
    const { done } = await run({
      method: 'GET',
      headers: {
        'content-type': 'multipart/form-data',
        origin: 'https://evil.example',
      },
    })

    expect(done).toBe(true)
  })

  it('refuses a write with the session cookie and no Origin (TASKS 1.17)', async () => {
    const { done, sent } = await run({
      method: 'POST',
      headers: {
        'content-type': 'multipart/form-data; boundary=x',
        cookie: `${ACCESS_TOKEN_COOKIE}=token`,
      },
    })

    expect(done).toBe(false)
    expect(sent.status).toBe(403)
    expect(sent.body).toEqual({
      message: 'Origem não permitida',
      status: 403,
      code: 'FORBIDDEN',
    })
  })

  it('refuses it with only the refresh cookie too', async () => {
    const { done } = await run({
      method: 'DELETE',
      headers: { cookie: `${REFRESH_TOKEN_COOKIE}=token` },
    })

    expect(done).toBe(false)
  })

  it('lets a write with the session cookie through on a same-site Sec-Fetch-Site', async () => {
    for (const site of ['same-origin', 'same-site']) {
      const { done } = await run({
        method: 'POST',
        headers: {
          cookie: `${ACCESS_TOKEN_COOKIE}=token`,
          'sec-fetch-site': site,
        },
      })
      expect(done).toBe(true)
    }
  })

  it('refuses a cross-site Sec-Fetch-Site with the session cookie', async () => {
    const { done } = await run({
      method: 'POST',
      headers: {
        cookie: `${ACCESS_TOKEN_COOKIE}=token`,
        'sec-fetch-site': 'cross-site',
      },
    })

    expect(done).toBe(false)
  })

  it('lets a write with the session cookie through from the allowlisted Origin', async () => {
    const { done } = await run({
      method: 'PUT',
      headers: {
        cookie: `${ACCESS_TOKEN_COOKIE}=token`,
        origin: 'http://localhost:5173',
      },
    })

    expect(done).toBe(true)
  })

  it('lets the SSR server renew the session: cookie, no Origin, refresh route', async () => {
    const { done } = await run({
      method: 'POST',
      routeUrl: '/authentication/refresh-token',
      headers: { cookie: `${REFRESH_TOKEN_COOKIE}=token` },
    })

    expect(done).toBe(true)
  })

  it('lets a write with no cookie and no Origin through (MCP, token integration)', async () => {
    const { done } = await run({
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer lcai_token',
      },
    })

    expect(done).toBe(true)
  })

  it('refuses a JSON write from a foreign origin (CORS no longer throws)', async () => {
    const { done } = await run({
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://evil.example',
      },
    })

    expect(done).toBe(false)
  })
})
