/// <reference types="vite/client" />
import type * as Undici from 'undici'
import { describe, expect, it, vi } from 'vitest'

import {
  fakeLookup,
  provideOutbound,
  useOutboundMocks,
} from '#tests/outbound-fixtures'

const lookupMock = vi.hoisted(() => vi.fn())
vi.mock('node:dns/promises', () => ({ lookup: lookupMock }))

const fetchMock = vi.hoisted(() => vi.fn())
vi.mock('undici', async (importOriginal) => ({
  ...(await importOriginal<typeof Undici>()),
  fetch: fetchMock,
}))

const { Response } = await import('undici')
type UndiciRequestInit = Undici.RequestInit
const { default: ClaudeProviderService } =
  await import('#services/llm-chat/internal/claude-provider/claude-provider.service')
const { configureServiceTest } = await import('fastify-decorators/testing')

/**
 * The Anthropic adapter called `fetch` without `signal`: a connection accepted and
 * never answered held the chat message -- and, since the turn gate,
 * the whole connection -- for as long as the other side wanted. The sibling adapter
 * (OpenAI-compat) already passed `timeoutMs: 120_000`.
 */
useOutboundMocks(lookupMock, fetchMock, fakeLookup({}, '160.79.104.10'))

describe('chat > Claude provider: time cap', () => {
  it('the call carries an AbortSignal', async () => {
    let seen: UndiciRequestInit['signal']

    fetchMock.mockImplementation(
      async (_url: unknown, init: UndiciRequestInit) => {
        seen = init.signal
        return new Response(
          JSON.stringify({ content: [], stop_reason: 'end' }),
          {
            headers: { 'content-type': 'application/json' },
          },
        )
      },
    )

    const service = configureServiceTest({
      service: ClaudeProviderService,
      mocks: [provideOutbound()],
    })
    const provider = service.create({
      apiKey: 'chave',
      model: 'claude-sonnet-4',
    })

    await provider.complete({ messages: [{ role: 'user', content: 'oi' }] })

    expect(seen).toBeInstanceOf(AbortSignal)
    expect(seen?.aborted).toBe(false)
  })
})
