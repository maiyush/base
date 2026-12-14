/// <reference types="vite/client" />
import { configureServiceTest } from 'fastify-decorators/testing'
import type * as Undici from 'undici'
import { describe, expect, it, vi } from 'vitest'

import OpenAiCompatProviderService from '#services/llm-chat/internal/openai-compat-provider/openai-compat-provider.service'
import {
  fakeLookup,
  provideOutbound,
  useOutboundMocks,
} from '#tests/outbound-fixtures'

const lookupMock = vi.hoisted(() => vi.fn())
vi.mock('node:dns/promises', () => ({ lookup: lookupMock }))

// `safeFetch` uses undici's `fetch` (with the `Agent` that pins the IP); that is what
// gets swapped, not the global one.
const fetchMock = vi.hoisted(() => vi.fn())
vi.mock('undici', async (importOriginal) => ({
  ...(await importOriginal<typeof Undici>()),
  fetch: fetchMock,
}))

/**
 * `LLM_BASE_URL` is written by whoever has MANAGE_SETTINGS and travels with the
 * API key in the `Authorization` header. It went straight to `fetch`: pointing the base to
 * one's own host handed over the key, and pointing it to `169.254.169.254` made the
 * server fetch the instance metadata.
 */

// From the container (`configureServiceTest`); without `useContainer`, because the spec
// uses `vi.mock`. The only dependency is the outbound guard, which runs for real.
const service = configureServiceTest({
  service: OpenAiCompatProviderService,
  mocks: [provideOutbound()],
})

function complete(baseUrl: string): Promise<unknown> {
  return service
    .create({ baseUrl, apiKey: 'sk-secreta', model: 'gpt-4o' })
    .complete({ messages: [{ role: 'user', content: 'oi' }] })
}

useOutboundMocks(
  lookupMock,
  fetchMock,
  fakeLookup({ localhost: '127.0.0.1' }, '93.184.216.34'),
)

describe('llm > base url', () => {
  it.each([
    ['metadados de nuvem', 'http://169.254.169.254/latest'],
    ['loopback', 'http://127.0.0.1:11434/v1'],
    ['rede privada', 'http://10.0.0.7:8000/v1'],
  ])('refuses %s before sending the key', async (_label, baseUrl) => {
    const fetchSpy = fetchMock

    await expect(complete(baseUrl)).rejects.toMatchObject({
      code: 'OUTBOUND_TARGET_BLOCKED',
    })

    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('refuses a scheme that is not http(s)', async () => {
    await expect(complete('file:///etc')).rejects.toMatchObject({
      code: 'OUTBOUND_TARGET_BLOCKED',
    })
  })

  it('chama o destino publico', async () => {
    fetchMock.mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            choices: [{ message: { role: 'assistant', content: 'ola' } }],
          }),
          { status: 200 },
        ),
    )

    await expect(complete('https://api.openai.com/v1')).resolves.toMatchObject({
      finishReason: 'stop',
    })
  })
})
