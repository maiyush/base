// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import * as React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  HTTPError,
  HTTPErrorCode,
  HTTPStatus,
  leaveLostSession,
} from '#/integrations/tanstack-query/http'

import { useLostSessionRedirect } from './-use-lost-session'

vi.mock('#/integrations/tanstack-query/http', async (importOriginal) => {
  const actual: Record<string, unknown> = await importOriginal()
  return { ...actual, leaveLostSession: vi.fn() }
})

const unauthorized = new HTTPError({
  message: 'Sessão expirada',
  status: HTTPStatus.UNAUTHORIZED,
  code: HTTPErrorCode.AUTHENTICATION_REQUIRED,
})

// Wrong current password on the profile: a 401 with the session still alive.
const wrongPassword = new HTTPError({
  message: 'Senha atual incorreta',
  status: HTTPStatus.UNAUTHORIZED,
  code: HTTPErrorCode.INVALID_CREDENTIALS,
})

const forbidden = new HTTPError({
  message: 'Acesso negado',
  status: HTTPStatus.FORBIDDEN,
  code: 'ACCESS_DENIED',
})

function mount(isAuthenticated: boolean): {
  readonly client: QueryClient
  readonly unmount: () => void
} {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const { unmount } = renderHook(
    () => useLostSessionRedirect(isAuthenticated),
    {
      wrapper: ({ children }: { readonly children: React.ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  )
  return { client, unmount }
}

async function failQuery(client: QueryClient, error: Error): Promise<void> {
  try {
    await client.fetchQuery({
      queryKey: ['probe', error],
      queryFn: (): Promise<never> => Promise.reject(error),
    })
  } catch {
    // The rejection is the point; the cache event is what is asserted.
  }
}

async function failMutation(client: QueryClient, error: Error): Promise<void> {
  const mutation = client.getMutationCache().build(client, {
    mutationFn: (): Promise<never> => Promise.reject(error),
  })
  try {
    await mutation.execute(undefined)
  } catch {
    // The rejection is the point; the cache event is what is asserted.
  }
}

afterEach(() => {
  vi.mocked(leaveLostSession).mockClear()
})

describe('useLostSessionRedirect', () => {
  it('sends a 401 from a query to the sign-in exit', async () => {
    const { client } = mount(true)
    await failQuery(client, unauthorized)
    expect(leaveLostSession).toHaveBeenCalledWith(unauthorized)
  })

  it('sends a 401 from a mutation to the sign-in exit', async () => {
    const { client } = mount(true)
    await failMutation(client, unauthorized)
    expect(leaveLostSession).toHaveBeenCalledWith(unauthorized)
  })

  it('ignores errors that are not a lost session', async () => {
    const { client } = mount(true)
    await failQuery(client, forbidden)
    await failMutation(client, forbidden)
    expect(leaveLostSession).not.toHaveBeenCalled()
  })

  it('keeps the screen on a wrong password (401 INVALID_CREDENTIALS)', async () => {
    const { client } = mount(true)
    await failMutation(client, wrongPassword)
    expect(leaveLostSession).not.toHaveBeenCalled()
  })

  it('does not listen without a session (anonymous on a public table)', async () => {
    const { client } = mount(false)
    await failQuery(client, unauthorized)
    await failMutation(client, unauthorized)
    expect(leaveLostSession).not.toHaveBeenCalled()
  })

  it('stops listening after unmount', async () => {
    const { client, unmount } = mount(true)
    unmount()
    await failQuery(client, unauthorized)
    expect(leaveLostSession).not.toHaveBeenCalled()
  })
})
