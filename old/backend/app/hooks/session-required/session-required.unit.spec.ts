import { describe, expect, it } from 'vitest'

import { PUBLIC_ROUTE } from '#core/controllers'
import type { SessionRequiredHookContract } from '#hooks/session-required/session-required.contract'
import SessionRequiredHookService from '#hooks/session-required/session-required.service'
import { fromContainer } from '#tests/di-fixtures'
import { inRequest } from '#tests/fastify-fixtures'

const hook = fromContainer<SessionRequiredHookContract>(
  SessionRequiredHookService,
)

/** The refusal the hook answered, or `null` when it let the request through. */
async function outcome(
  shape: Parameters<typeof inRequest>[0],
): Promise<unknown> {
  let refused: unknown = null
  await inRequest(shape, (request) => {
    refused = hook().handle(request)
  })
  return refused
}

describe('session-required hook (deny by default, backend.md §4.10)', () => {
  it('refuses a route without session and without the public mark (401)', async () => {
    expect(
      await outcome({ method: 'POST', routeUrl: '/forgotten-guard' }),
    ).toEqual({ code: 'AUTHENTICATION_REQUIRED' })
  })

  it('lets a route marked PUBLIC_ROUTE through without session', async () => {
    expect(
      await outcome({ routeUrl: '/health-check', config: PUBLIC_ROUTE }),
    ).toBeNull()
  })

  it('marks preflight and documentation routes as public, nothing else', () => {
    const marked = (method: 'GET' | 'OPTIONS', url: string): unknown => {
      const route = { method, url, handler: (): void => undefined }
      hook().markKernelRoute(route)
      return Reflect.get(route, 'config')
    }

    expect(marked('OPTIONS', '*')).toEqual(PUBLIC_ROUTE)
    expect(marked('GET', '/openapi.json')).toEqual(PUBLIC_ROUTE)
    expect(marked('GET', '/documentation/static/index.html')).toEqual(
      PUBLIC_ROUTE,
    )
    expect(marked('GET', '/documentation-fake')).toBeUndefined()
    expect(marked('GET', '/tables/paginated')).toBeUndefined()
  })
})
