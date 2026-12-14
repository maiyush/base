import { MutationObserver, QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'

import type { WorkspaceAiAccessCreateResponse } from '@lowcodejs/shared'

import { aiAccessCreateMutationOptions } from './mutations/ai-access'

/**
 * The agent credential comes back with the secret **only once**, and the mutation
 * without an observer stayed 5 min in the MutationCache (the default `gcTime`) with
 * it inside, readable by any page code and by devtools after the modal
 * closed.
 */
describe('ai-access > secret out of the MutationCache', () => {
  it('the mutation leaves the cache as soon as the observer goes away', async () => {
    vi.useFakeTimers()
    const client = new QueryClient()
    const observer = new MutationObserver(client, {
      ...aiAccessCreateMutationOptions(),
      mutationFn: (): Promise<WorkspaceAiAccessCreateResponse> =>
        Promise.resolve({
          _id: 'c1',
          label: 'agente',
          tokenPrefix: 'lcjs_ab',
          expiresAt: '2026-12-31T00:00:00.000Z',
          name: 'agente',
          secret: 'segredo-de-uma-vez',
          mcpUrl: 'https://api.example/mcp',
          workspace: null,
        }),
    })
    const unsubscribe = observer.subscribe(() => undefined)

    await observer.mutate({
      slug: 'quadro',
      label: 'agente',
      expiresInDays: 90,
    })
    expect(
      JSON.stringify(
        client
          .getMutationCache()
          .getAll()
          .map((m) => m.state.data),
      ),
    ).toContain('segredo-de-uma-vez')

    // The modal closes: the observer leaves.
    unsubscribe()
    observer.reset()
    await vi.runAllTimersAsync()

    expect(client.getMutationCache().getAll()).toHaveLength(0)
    vi.useRealTimers()
  })
})
