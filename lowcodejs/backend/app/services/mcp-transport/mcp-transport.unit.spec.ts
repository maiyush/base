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

const fetchMock = vi.hoisted(() => vi.fn())
vi.mock('undici', async (importOriginal) => ({
  ...(await importOriginal<typeof Undici>()),
  fetch: fetchMock,
}))

const { Response } = await import('undici')
const { default: McpTransportService } =
  await import('#services/mcp-transport/mcp-transport.service')

useOutboundMocks(lookupMock, fetchMock, fakeLookup({ mcp: '172.20.0.5' }))

/** What the fake MCP server answers to each JSON-RPC method. */
const ANSWERS: Record<string, object> = {
  initialize: {
    protocolVersion: '2025-06-18',
    capabilities: { tools: {} },
    serverInfo: { name: 'fake-mcp', version: '1.0.0' },
  },
  'tools/list': {
    tools: [
      {
        name: 'rows_list',
        title: 'List rows',
        description: 'Lists rows.',
        inputSchema: { type: 'object', properties: { table: {} } },
        annotations: { readOnlyHint: true },
        _meta: { vendor: 'x' },
      },
    ],
  },
  'tools/call': {
    content: [
      { type: 'text', text: 'two ' },
      { type: 'image', data: 'AAAA', mimeType: 'image/png' },
      { type: 'text', text: 'rows' },
    ],
  },
}

/** The JSON-RPC requests the fake server received, in order. */
const received: Array<{ method: string; params: unknown }> = []

beforeEach(() => {
  received.length = 0
  fetchMock.mockImplementation(
    async (_url: unknown, init: { body?: unknown }) => {
      const message: unknown = JSON.parse(String(init.body))
      if (typeof message !== 'object' || message === null) return null
      const method = Reflect.get(message, 'method')
      received.push({ method, params: Reflect.get(message, 'params') })
      const id = Reflect.get(message, 'id')
      if (id === undefined) return new Response('', { status: 202 })
      return new Response(
        JSON.stringify({ jsonrpc: '2.0', id, result: ANSWERS[method] ?? {} }),
        { headers: { 'content-type': 'application/json' } },
      )
    },
  )
})

async function connect(): ReturnType<
  InstanceType<typeof McpTransportService>['connect']
> {
  return new McpTransportService(realOutbound()).connect({
    url: new URL('http://mcp:3000/mcp'),
    headers: {},
    allowPrivate: true,
  })
}

describe('chat > McpTransportService.connect', () => {
  it('answers the listed tools in the project shape, without SDK extras', async () => {
    const session = await connect()

    expect(session.tools).toEqual([
      {
        name: 'rows_list',
        title: 'List rows',
        description: 'Lists rows.',
        inputSchema: { type: 'object', properties: { table: {} } },
        annotations: { readOnlyHint: true },
      },
    ])
  })

  it('runs a tool and answers its text, other content as its type', async () => {
    const session = await connect()

    const text = await session.callTool('rows_list', { table: 'clients' })

    expect(text).toBe('two [image]rows')
    expect(received.find((item) => item.method === 'tools/call')).toEqual({
      method: 'tools/call',
      params: { name: 'rows_list', arguments: { table: 'clients' } },
    })
  })
})
