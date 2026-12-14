import { QueryClient } from '@tanstack/react-query'
import { isRedirect } from '@tanstack/react-router'
import { describe, expect, it, vi } from 'vitest'

import { HTTPError } from '#/integrations/tanstack-query/http'
import { profileQueryOptions } from '#/integrations/tanstack-query/queries/user'
import { makeGroup, makeUser } from '#/lib/test-factories'

import { requireMaster, requireTableAction } from './require-area'

const failure = vi.hoisted(() => ({ status: 403 }))

vi.mock(
  '#/integrations/tanstack-query/queries/table',
  async (importOriginal) => {
    const actual = await importOriginal<Record<string, unknown>>()
    return {
      ...actual,
      tableQueryOptions: (
        slug: string,
      ): { queryKey: Array<string>; queryFn: () => never } => ({
        queryKey: ['tables', 'detail', slug],
        queryFn: (): never => {
          throw new HTTPError({
            message: 'falha',
            status: failure.status,
            code: 'E2E',
          })
        },
      }),
    }
  },
)

/** The promise rejection, or `undefined` if it resolved. */
async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise
  } catch (error) {
    return error
  }
  return undefined
}

function client(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } })
}

describe('requireTableAction', () => {
  // PERM-03b: a private table for a non-member responds 403 on GET; the
  // guard returned the error and SSR showed "Algo deu errado" (500).
  it('403 on the table becomes a redirect to the initial route', async () => {
    failure.status = 403
    const result = await rejectionOf(
      requireTableAction(client(), 'privada', 'UPDATE_TABLE'),
    )
    expect(isRedirect(result)).toBe(true)
  })

  it('any other error keeps bubbling up', async () => {
    failure.status = 500
    const result = await rejectionOf(
      requireTableAction(client(), 'privada', 'UPDATE_TABLE'),
    )
    expect(result).toBeInstanceOf(HTTPError)
  })
})

describe('requireMaster', () => {
  function clientOf(slug: string): QueryClient {
    const queryClient = client()
    queryClient.setQueryData(
      profileQueryOptions().queryKey,
      makeUser({ group: makeGroup({ slug }) }),
    )
    return queryClient
  }

  it('lets the MASTER in', () => {
    expect(() => requireMaster(clientOf('MASTER'))).not.toThrow()
  })

  it.each(['ADMINISTRATOR', 'REGISTERED'])(
    'sends %s back to the default route',
    (slug) => {
      let thrown: unknown
      try {
        requireMaster(clientOf(slug))
      } catch (error) {
        thrown = error
      }
      expect(isRedirect(thrown)).toBe(true)
    },
  )

  it('sends a visitor with no session back', () => {
    let thrown: unknown
    try {
      requireMaster(client())
    } catch (error) {
      thrown = error
    }
    expect(isRedirect(thrown)).toBe(true)
  })
})
