import { afterEach, expect, test, vi } from 'vitest'

import { shapeGuard } from '#/lib/payload-guard'
import { textOf } from '#/lib/text-of'
import { WORKSPACE_COOKIE, WORKSPACE_HEADER } from '#/lib/workspace-cookie'

import {
  HTTPError,
  HTTPErrorCode,
  HTTPStatus,
  leaveLostSession,
  request,
  requestChecked,
  send,
} from './http'
import { runInRequestScope } from './http.server'

/**
 * The `Cookie` the browser would have sent to Nitro on this request.
 *
 * Without the Start compiler, `createIsomorphicFn` resolves to the `.server()`
 * branch (the fallback declared in `@tanstack/start-fn-stubs`), so it is this
 * header, not `document.cookie`, that feeds the session forwarding and the
 * `X-Workspace`. That is exactly the SSR path, the hardest to get right and the
 * only one that cannot be checked by opening the browser.
 */
let inboundCookie: string | undefined

vi.mock('@tanstack/react-start/server', () => ({
  getRequestHeader: (name: string): string | undefined => {
    if (name !== 'cookie') return undefined
    return inboundCookie
  },
  // Outside a request cycle there is no outgoing response to write to, and the
  // `catch` of `applySetCookie` covers that.
  appendResponseHeader: (): never => {
    throw new Error('sem requisição em curso')
  },
}))

/**
 * Responds 401 with the guard `code` on every private route, and an empty 200 on
 * refresh, counting how many times refresh was called.
 *
 * The replay 401 is on purpose: what is being measured is how many renewals go
 * out, not whether the second attempt passes.
 */
function respondExpired(): Array<string> {
  const refreshes: Array<string> = []

  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const url = textOf(input)

    if (url.includes('/authentication/refresh-token')) {
      refreshes.push(url)
      return Promise.resolve(new Response(null, { status: 204 }))
    }

    return Promise.resolve(
      new Response(
        JSON.stringify({
          message: 'Autenticação necessária',
          status: 401,
          code: HTTPErrorCode.AUTHENTICATION_REQUIRED,
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      ),
    )
  })

  return refreshes
}

function respond(status: number, body?: unknown): void {
  let payload: string | null = null
  if (body !== undefined) payload = JSON.stringify(body)

  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(payload, {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
}

/** The calls the `fetch` mock recorded, already typed. */
function calls(): Array<[unknown, RequestInit | undefined]> {
  return vi
    .mocked(globalThis.fetch)
    .mock.calls.map(([input, init]) => [input, init])
}

/** Captures the rejection already typed; `.catch((e) => e)` would return `unknown`. */
async function rejection(promise: Promise<unknown>): Promise<HTTPError> {
  try {
    await promise
  } catch (error) {
    if (error instanceof HTTPError) return error
    throw error
  }

  throw new Error('esperava rejeição, a promessa resolveu')
}

/** The `init` `send` passed to `fetch`, read from the call the mock recorded. */
function sentInit(call = 0): RequestInit | undefined {
  const recorded = calls()[call]
  if (!recorded) throw new Error(`o mock nao registrou a chamada ${call}`)
  const [, init] = recorded
  return init
}

/**
 * The headers `send` built. Through `Headers`, which is what `fetch` reads: header
 * names are case insensitive.
 */
function sentHeaders(call = 0): Headers {
  return new Headers(sentInit(call)?.headers)
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  inboundCookie = undefined
})

test('204 resolves without trying to read JSON', async () => {
  // Every bodyless 2xx is 204 (sign-in, refresh, deletions). A `.json()` here
  // would throw `SyntaxError`, which is not `HTTPError` and would escape the whole
  // `onError` ladder of the application.
  respond(204)

  await expect(request('/authentication/sign-in')).resolves.toBeNull()
})

test('422 becomes a field error', async () => {
  respond(422, {
    message: 'Requisição inválida',
    status: 422,
    code: HTTPErrorCode.VALIDATION_ERROR,
    errors: { email: 'Email inválido' },
  })

  const error = await rejection(request('/authentication/sign-in'))

  expect(error).toBeInstanceOf(HTTPError)
  expect(error.status).toBe(422)
  expect(error.code).toBe(HTTPErrorCode.VALIDATION_ERROR)
  expect(error.isFieldError).toBe(true)
  expect(error.isServerError).toBe(false)
  expect(error.errors).toEqual({ email: 'Email inválido' })
})

test('credential 401 is neither a field error nor a server error', async () => {
  respond(401, {
    message: 'Credenciais inválidas',
    status: 401,
    code: HTTPErrorCode.INVALID_CREDENTIALS,
  })

  const error = await rejection(request('/authentication/sign-in'))

  expect(error.isFieldError).toBe(false)
  expect(error.isServerError).toBe(false)
  expect(error.message).toBe('Credenciais inválidas')
})

test('credential 401 does not trigger refresh', async () => {
  respond(401, {
    message: 'Credenciais inválidas',
    status: 401,
    code: HTTPErrorCode.INVALID_CREDENTIALS,
  })

  await rejection(request('/authentication/sign-in'))

  // Renewing a token because of a wrong password would be an extra request by mistake.
  expect(calls()).toHaveLength(1)
})

test('401 carries the form message in errors.root', async () => {
  respond(401, {
    message: 'Credenciais inválidas',
    status: 401,
    code: HTTPErrorCode.INVALID_CREDENTIALS,
    errors: { root: 'Dados de acesso inválidos' },
  })

  const error = await rejection(request('/authentication/sign-in'))

  expect(error.errors?.root).toBe('Dados de acesso inválidos')
  expect(error.isServerError).toBe(false)
})

test('500 is a server error', async () => {
  respond(500, {
    message: 'Erro interno do servidor',
    status: 500,
    code: 'SERVER_ERROR',
  })

  const error = await rejection(request('/tables'))

  expect(error.isServerError).toBe(true)
})

test('unreadable body keeps the real response status', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response('<html>502 Bad Gateway</html>', { status: 502 }),
  )

  const error = await rejection(request('/tables'))

  expect(error.status).toBe(502)
  expect(error.code).toBe(HTTPErrorCode.UNKNOWN_ERROR)
  expect(error.isServerError).toBe(true)
})

test('network failure becomes HTTPError with a synthetic status', async () => {
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(
    new TypeError('Failed to fetch'),
  )

  const error = await rejection(request('/tables'))

  expect(error).toBeInstanceOf(HTTPError)
  expect(error.status).toBe(HTTPStatus.NETWORK)
  expect(error.isServerError).toBe(true)
})

test('in the same scope, five simultaneous 401s renew only once', async () => {
  inboundCookie = 'accessToken=old; refreshToken=r'
  const refreshes = respondExpired()

  await runInRequestScope(async () => {
    const pending = Array.from({ length: 5 }, () =>
      rejection(request('/profile')),
    )

    await Promise.all(pending)
  })

  expect(refreshes).toHaveLength(1)
})

// PERM-02: on SSR every visitor shares this server's address, and the refresh route
// is rate limited per address. A render without a refresh token has nothing to renew,
// so its 401 goes straight to the route guard.
test('on SSR, a 401 without a refresh cookie does not try to renew', async () => {
  inboundCookie = 'activeWorkspaceSlug=alpha'
  const refreshes = respondExpired()

  const error = await runInRequestScope(() => rejection(request('/profile')))

  expect(refreshes).toHaveLength(0)
  expect(error.status).toBe(HTTPStatus.UNAUTHORIZED)
})

test('different scopes each renew on their own', async () => {
  inboundCookie = 'accessToken=old; refreshToken=r'
  const refreshes = respondExpired()

  // They are two visitors, with different cookies. Sharing the renewal between
  // them would give one the other's renewed cookie, and that, not token rotation,
  // is what makes per-request scope mandatory here.
  await Promise.all([
    runInRequestScope(() => rejection(request('/profile'))),
    runInRequestScope(() => rejection(request('/profile'))),
  ])

  expect(refreshes).toHaveLength(2)
})

test('the queryFn signal reaches fetch', async () => {
  respond(200, { _id: '1' })
  const controller = new AbortController()

  await request('/profile', { signal: controller.signal })

  const init = sentInit()
  // The object is not the caller's: `request` combines it with the `TIMEOUT`
  // deadline through `AbortSignal.any`. What must keep holding is the effect, and
  // the effect is what gets measured; comparing identity would lock the
  // implementation, not the behavior.
  expect(init?.signal?.aborted).toBe(false)

  controller.abort()
  expect(init?.signal?.aborted).toBe(true)
})

test('the request has a deadline even without a caller signal', async () => {
  respond(200, { _id: '1' })

  await request('/profile')

  // Without a deadline, a server that accepts the connection and does not respond
  // leaves the promise hanging until the operating system limit, and on SSR that
  // holds the whole HTML response. The `signal` exists even when nobody passed one.
  const init = sentInit()
  expect(init?.signal).toBeInstanceOf(AbortSignal)
  expect(init?.signal?.aborted).toBe(false)
})

test('the caller deadline applies, and `timeout` does not leak into fetch', async () => {
  // An import or a clone with data runs entirely inside the request.
  // With the common cap the client aborted at 15s with "não foi possível
  // conectar" while the server finished. `timeout` is the key the caller uses
  // to say the wait is legitimate, and it is ours, not `fetch`'s.
  vi.spyOn(globalThis, 'fetch').mockImplementation(
    (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          // The abort reason is the DOMException `fetch` rejects with.
          const reason: unknown = init.signal?.reason
          if (reason instanceof Error) reject(reason)
        })
      }),
  )

  const error = await rejection(request('/tools/import-table', { timeout: 5 }))

  // The expired deadline has its own code: going out as NETWORK_ERROR ("nao foi
  // possivel conectar") said the server was down, and it was not.
  expect(error.status).toBe(HTTPStatus.NETWORK)
  expect(error.code).toBe(HTTPErrorCode.REQUEST_TIMEOUT)

  const init = sentInit()
  expect(init).not.toHaveProperty('timeout')
  expect(init?.signal?.aborted).toBe(true)
})

test('the signal survives the replay after refresh', async () => {
  inboundCookie = 'accessToken=old; refreshToken=r'
  respondExpired()
  const controller = new AbortController()

  await runInRequestScope(() =>
    rejection(request('/profile', { signal: controller.signal })),
  )

  // The replay reuses the original `init`. Losing the signal here would leave the
  // second attempt running after the screen had already unmounted.
  const replay = calls().filter(([input]) => String(input).includes('/profile'))

  expect(replay).toHaveLength(2)
  // Same as the test above: each attempt gets the caller signal combined with its
  // own deadline, so what is measured is the effect. Both must abort together; a
  // replay that survived the unmount is exactly the leak this test exists to
  // catch.
  for (const [, init] of replay) expect(init?.signal?.aborted).toBe(false)

  controller.abort()

  for (const [, init] of replay) expect(init?.signal?.aborted).toBe(true)
})

test('the incoming cookie is forwarded verbatim to the API', async () => {
  inboundCookie = 'accessToken=abc; outro=1'
  respond(200, { _id: '1' })

  await request('/profile')

  // Verbatim: reinterpreting any part would only open room for the cookie the
  // API receives to diverge from what the browser sent.
  expect(sentHeaders().get('cookie')).toBe('accessToken=abc; outro=1')
})

test('the active workspace goes in the X-Workspace header', async () => {
  inboundCookie = `${WORKSPACE_COOKIE}=alpha; accessToken=abc`
  respond(200, [])

  await request('/tables')

  expect(sentHeaders().get(WORKSPACE_HEADER)).toBe('alpha')
})

test('without an active workspace the header is not sent', async () => {
  inboundCookie = 'accessToken=abc'
  respond(200, [])

  await request('/workspaces')

  expect(sentHeaders().has(WORKSPACE_HEADER)).toBe(false)
})

test('the caller X-Workspace wins over the active workspace', async () => {
  inboundCookie = `${WORKSPACE_COOKIE}=alpha`
  respond(200, [])

  // The invite picker forces the installation plane with an empty header. It is
  // spread order, and a regression in it is silent: the list comes back with the
  // wrong scope, with no error at all.
  await request('/users/paginated', { headers: { [WORKSPACE_HEADER]: '' } })

  expect(sentHeaders().get(WORKSPACE_HEADER)).toBe('')
})

test('send returns the raw Response and still throws on error', async () => {
  respond(200, { ok: true })

  const response = await send('/tables/x/rows/export-csv')
  expect(response.status).toBe(200)
  expect(await response.text()).toBe('{"ok":true}')

  respond(403, { message: 'Acesso negado', status: 403, code: 'FORBIDDEN' })

  const error = await rejection(send('/tables/x/rows/export-csv'))
  expect(error.status).toBe(403)
})

test('an expired deadline comes out as REQUEST_TIMEOUT, not as a network failure', async () => {
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(
    new DOMException('signal timed out', 'TimeoutError'),
  )

  await expect(request('/qualquer')).rejects.toMatchObject({
    code: HTTPErrorCode.REQUEST_TIMEOUT,
  })
})

test('a cancellation by the caller comes out as REQUEST_ABORTED', async () => {
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(
    new DOMException('aborted', 'AbortError'),
  )

  await expect(request('/qualquer')).rejects.toMatchObject({
    code: HTTPErrorCode.REQUEST_ABORTED,
  })
})

test('200 with a non-JSON body becomes HTTPError, not SyntaxError', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response('<html>manutencao</html>', { status: 200 }),
  )

  const failure = await rejection(request('/qualquer'))
  expect(failure).toBeInstanceOf(HTTPError)
  expect(failure).toMatchObject({
    status: 200,
    code: HTTPErrorCode.INVALID_RESPONSE_BODY,
  })
})

test('requestChecked returns the body in shape and rejects what deviates from it', async () => {
  const isList = shapeGuard<{ data: Array<string> }>({ data: 'array' })
  vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ data: ['a'] }), { status: 200 }),
    )
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ items: [] }), { status: 200 }),
    )

  await expect(requestChecked('/lista', isList)).resolves.toEqual({
    data: ['a'],
  })
  const failure = await rejection(requestChecked('/lista', isList))
  expect(failure).toMatchObject({
    status: 200,
    code: HTTPErrorCode.INVALID_RESPONSE_BODY,
  })
})

test('caller headers in a Headers instance reach fetch', async () => {
  respond(200)

  await request('/users/paginated', {
    headers: new Headers({ 'X-Custom': 'um' }),
  })

  expect(sentHeaders().get('x-custom')).toBe('um')
})

test('sends the current locale as Accept-Language, pt-BR when none was chosen', async () => {
  respond(200)

  await request('/users/paginated')

  expect(sentHeaders().get('accept-language')).toBe('pt-BR')
})

test('the caller can override Accept-Language', async () => {
  respond(200)

  await request('/users/paginated', { headers: { 'accept-language': 'en' } })

  expect(sentHeaders().get('accept-language')).toBe('en')
})

test('the caller X-Workspace in another case replaces the active one, without adding', async () => {
  inboundCookie = `${WORKSPACE_COOKIE}=alpha`
  respond(200)

  await request('/users/paginated', {
    headers: { [WORKSPACE_HEADER.toLowerCase()]: 'beta' },
  })

  expect(sentHeaders().get(WORKSPACE_HEADER)).toBe('beta')
})

/**
 * The browser: with `window`, the test `createIsomorphicFn` picks the
 * `.client()` branch (`src/test/isomorphic-fn.setup.ts`); without it, the transport
 * treats it as the server and only rethrows. `location` and the empty cookie are
 * the minimum the browser branches read.
 */
function stubBrowser(pathname: string): ReturnType<typeof vi.fn> {
  const assign = vi.fn()
  vi.stubGlobal('window', { location: { pathname, assign } })
  vi.stubGlobal('document', { cookie: '' })
  return assign
}

/** Guard 401 on every route, and refresh responds with the given `code`. */
function respondRefreshFailing(code: string): void {
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    let body: { message: string; status: number; code: string } = {
      message: 'Autenticação necessária',
      status: 401,
      code: HTTPErrorCode.AUTHENTICATION_REQUIRED,
    }
    if (textOf(input).includes('/authentication/refresh-token')) {
      body = { message: 'Refresh falhou', status: 401, code }
    }

    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
  })
}

test('a visitor without a session (no refresh cookie) is not sent to login', async () => {
  const assign = stubBrowser('/tables/publica')
  respondRefreshFailing(HTTPErrorCode.MISSING_REFRESH_TOKEN)

  const error = await rejection(request('/profile'))

  expect(error.code).toBe(HTTPErrorCode.MISSING_REFRESH_TOKEN)
  expect(assign).not.toHaveBeenCalled()
})

test('a session that expired for good still goes to login', async () => {
  const assign = stubBrowser('/tables')
  respondRefreshFailing(HTTPErrorCode.INVALID_REFRESH_TOKEN)

  await rejection(request('/profile'))

  expect(assign).toHaveBeenCalledTimes(1)
})

test('several queries with 401 in the same document send to login only once', async () => {
  const assign = stubBrowser('/tables')
  respondRefreshFailing(HTTPErrorCode.INVALID_REFRESH_TOKEN)

  await Promise.all([
    rejection(request('/profile')),
    rejection(request('/workspaces')),
    rejection(request('/setting')),
  ])

  expect(assign).toHaveBeenCalledTimes(1)
})

test('lost session goes to the sign-in route with ?redirect= of the current screen', () => {
  const assign = vi.fn()
  vi.stubGlobal('window', {
    location: { pathname: '/tables/clientes', search: '?page=2', assign },
  })
  vi.stubGlobal('document', { cookie: '' })

  leaveLostSession(
    new HTTPError({
      message: 'Sessão expirada',
      status: HTTPStatus.UNAUTHORIZED,
      code: HTTPErrorCode.AUTHENTICATION_REQUIRED,
    }),
  )

  expect(assign).toHaveBeenCalledWith(
    `/?redirect=${encodeURIComponent('/tables/clientes?page=2')}`,
  )
})
