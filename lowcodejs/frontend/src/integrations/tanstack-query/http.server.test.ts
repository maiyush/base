import { expect, test } from 'vitest'

import {
  hasRefreshCookie,
  mergeCookieHeader,
  requestScope,
  runInRequestScope,
} from './http.server'

test('replaces the existing pair and keeps the rest', () => {
  const merged = mergeCookieHeader('accessToken=velho.aaa; outro=1', [
    'accessToken=novo.bbb; Path=/; HttpOnly; Max-Age=86400',
  ])

  expect(merged).toBe('accessToken=novo.bbb; outro=1')
})

test('expired set-cookie removes the pair from the header instead of sending it empty', () => {
  const merged = mergeCookieHeader('accessToken=velho; refreshToken=r; x=1', [
    'accessToken=; Path=/; Max-Age=0',
    'refreshToken=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ])

  expect(merged).toBe('x=1')
})

test('appends a pair that did not exist yet', () => {
  const merged = mergeCookieHeader('outro=1', [
    'refreshToken=novo.ccc; Path=/; HttpOnly',
  ])

  expect(merged).toBe('outro=1; refreshToken=novo.ccc')
})

test('starts from a missing header', () => {
  expect(mergeCookieHeader(undefined, ['accessToken=novo.bbb; Path=/'])).toBe(
    'accessToken=novo.bbb',
  )
})

test('does not split the value on the inner `=`', () => {
  // A base64url JWT does not end in `=`, but `accountSessions` is percent-encoded
  // JSON and `=` appears inside the value. A `split('=')` would break it in the
  // middle, and the backend would get half of the sessions map.
  const merged = mergeCookieHeader(undefined, [
    'accountSessions=%7B%22a%22%3A%22b%3D%3D%22%7D; Path=/',
  ])

  expect(merged).toBe('accountSessions=%7B%22a%22%3A%22b%3D%3D%22%7D')
})

test('outside a request cycle there is no scope', () => {
  expect(requestScope()).toBeUndefined()
})

test('the scope is visible inside and goes away on exit', () => {
  const inside = runInRequestScope(() => requestScope())

  expect(inside).toEqual({ renewal: null })
  expect(requestScope()).toBeUndefined()
})

test('two concurrent runs do not share a scope', async () => {
  // This is the case that motivates the file: two visitors served by the same SSR
  // process at the same time. If the scope leaked from one to the other, one's
  // token renewal would be reused by the other, and the cookie the response
  // carries belongs to the first one's owner.
  async function visitante(marca: string): Promise<string | null | undefined> {
    return runInRequestScope(async () => {
      const scope = requestScope()
      if (!scope) throw new Error('escopo ausente dentro de runInRequestScope')
      scope.renewal = Promise.resolve(marca)

      // Yields the turn: without AsyncLocalStorage, this is where the other visitor
      // would overwrite this one's state.
      await new Promise((resolve) => setTimeout(resolve, 0))

      const current = requestScope()
      return await current?.renewal
    })
  }

  const [a, b] = await Promise.all([visitante('a'), visitante('b')])

  expect(a).toBe('a')
  expect(b).toBe('b')
})

// PERM-02/AUTH-09c: on SSR every visitor reaches the API from the Nitro IP, and the
// refresh route is rate limited per IP. An anonymous render that still tried to renew
// spent that shared quota and, once it ran out, the 429 became "Algo deu errado".
test('hasRefreshCookie: only a header with the refresh pair can renew', () => {
  expect(hasRefreshCookie(undefined)).toBe(false)
  expect(hasRefreshCookie('')).toBe(false)
  expect(hasRefreshCookie('activeWorkspaceSlug=a; theme=dark')).toBe(false)
  expect(hasRefreshCookie('refreshToken=; x=1')).toBe(false)
  expect(hasRefreshCookie('x=1; refreshToken=abc.def')).toBe(true)
  expect(hasRefreshCookie('__Host-refreshToken=abc; x=1')).toBe(true)
  expect(hasRefreshCookie('notrefreshToken=abc')).toBe(false)
})
