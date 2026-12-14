import fastifyCookie from '@fastify/cookie'
import { describe, expect, it } from 'vitest'

import CacheControlHookService from '#hooks/cache-control/cache-control.service'
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from '#services/session/session.service'
import { fromContainer } from '#tests/di-fixtures'
import { inRequest } from '#tests/fastify-fixtures'

const hook = fromContainer<CacheControlHookService>(CacheControlHookService)

async function cacheControlOf(
  headers: Record<string, string>,
): Promise<string | number | string[] | undefined> {
  let value: string | number | string[] | undefined
  await inRequest(
    { headers },
    (request, reply) => {
      hook().handle(request, reply)
      value = reply.getHeader('cache-control')
    },
    async (app) => {
      await app.register(fastifyCookie)
    },
  )
  return value
}

/**
 * An authenticated response is never cacheable by a shared cache (cache
 * deception, `backend.md` §5.7 item 8): the hook marks every response of a
 * request that carries a session.
 */
describe('cache-control hook', () => {
  it.each([
    ['the access cookie', { cookie: `${ACCESS_TOKEN_COOKIE}=token` }],
    ['the refresh cookie', { cookie: `${REFRESH_TOKEN_COOKIE}=token` }],
    ['a bearer token', { authorization: 'Bearer token' }],
  ])('marks private, no-store with %s', async (_label, headers) => {
    expect(await cacheControlOf(headers)).toBe('private, no-store')
  })

  it('leaves an anonymous request alone', async () => {
    expect(await cacheControlOf({})).toBeUndefined()
  })
})
