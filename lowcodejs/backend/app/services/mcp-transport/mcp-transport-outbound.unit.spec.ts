/// <reference types="vite/client" />
import type * as Undici from 'undici'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  fakeLookup,
  realOutbound,
  useOutboundMocks,
} from '#tests/outbound-fixtures'

const lookupMock = vi.hoisted(() => vi.fn())
vi.mock('node:dns/promises', () => ({ lookup: lookupMock }))

// Only `fetch` is fake; `Headers` and `Response` are those of undici, which is the
// implementation `safeFetch` uses.
const fetchMock = vi.hoisted(() => vi.fn())
vi.mock('undici', async (importOriginal) => ({
  ...(await importOriginal<typeof Undici>()),
  fetch: fetchMock,
}))

const { Response } = await import('undici')
const { NodeHttpTransport } =
  await import('#services/mcp-transport/mcp-transport.service')

/**
 * The Setting `MCP_SERVER_URL` is written through the Settings screen and was the
 * only outbound target of the backend without any guard: the transport spoke
 * raw `node:http`. Pointing the URL to `169.254.169.254` made the server
 * fetch the instance metadata, and the body came back to the client through the socket
 * error message.
 */
useOutboundMocks(lookupMock, fetchMock, fakeLookup({ mcp: '172.20.0.5' }))

beforeEach(() => {
  fetchMock.mockImplementation(
    async () =>
      new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: {} }), {
        headers: { 'content-type': 'application/json' },
      }),
  )
})

const CALL = { jsonrpc: '2.0', id: 1, method: 'tools/list' } as const

describe('chat > MCP transport: outbound guard', () => {
  it('refuses the cloud metadata endpoint', async () => {
    const transport = new NodeHttpTransport(
      realOutbound(),
      new URL('http://169.254.169.254/mcp'),
      {},
    )

    await expect(transport.send(CALL)).rejects.toThrow(
      /endereço interno|Destino não permitido/,
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('refuses the loopback disguised as mapped IPv6', async () => {
    const transport = new NodeHttpTransport(
      realOutbound(),
      new URL('http://[::ffff:127.0.0.1]/mcp'),
      {},
    )

    await expect(transport.send(CALL)).rejects.toThrow(
      /endereço interno|Destino não permitido/,
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('refuses a scheme that is not HTTP', async () => {
    const transport = new NodeHttpTransport(
      realOutbound(),
      new URL('file:///etc/passwd'),
      {},
    )

    await expect(transport.send(CALL)).rejects.toThrow(/Destino não permitido/)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('the MCP of the compose itself keeps passing', async () => {
    // `http://mcp:3000/mcp` resolves to the internal Docker network. It is the target
    // the operator wrote in `.env`, so `allowPrivate` comes `true`.
    const transport = new NodeHttpTransport(
      realOutbound(),
      new URL('http://mcp:3000/mcp'),
      {},
      true,
    )

    await transport.send(CALL)

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
