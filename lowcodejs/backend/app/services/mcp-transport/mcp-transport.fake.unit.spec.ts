import { describe, expect, it } from 'vitest'

import type { McpTransportOpenInput } from './mcp-transport.contract'
import { McpTransportContract } from './mcp-transport.contract'
import { McpTransportFake } from './mcp-transport.fake'

const INPUT: McpTransportOpenInput = {
  url: new URL('https://mcp.example.com/sse'),
  headers: { authorization: 'Bearer t' },
  allowPrivate: false,
}

const TOOL = {
  name: 'search',
  inputSchema: { type: 'object' },
} as const

describe('McpTransportFake', () => {
  it('honors the contract: it is an McpTransportContract', () => {
    expect(new McpTransportFake()).toBeInstanceOf(McpTransportContract)
  })

  it('opens the session with the fixed tools and keeps the target', async () => {
    const transport = new McpTransportFake()
    transport.tools = [TOOL]

    const session = await transport.connect(INPUT)

    expect(session.tools).toEqual([TOOL])
    expect(transport.connections).toEqual([INPUT])
  })

  it('runs the tool with the fixed text and keeps the call', async () => {
    const transport = new McpTransportFake()
    transport.results.set('search', 'achou 2')
    const session = await transport.connect(INPUT)

    const text = await session.callTool('search', { q: 'ana' })

    expect(text).toBe('achou 2')
    expect(transport.calls).toEqual([{ name: 'search', args: { q: 'ana' } }])
  })

  it('a tool in failing throws, like a server error', async () => {
    const transport = new McpTransportFake()
    transport.failing.add('search')
    const session = await transport.connect(INPUT)

    await expect(session.callTool('search', {})).rejects.toThrow('search')
  })

  it('a refused target throws and does not open a session', async () => {
    const transport = new McpTransportFake()
    transport.refuse = true

    await expect(transport.connect(INPUT)).rejects.toThrow('refused')
    expect(transport.connections).toEqual([])
  })

  it('the session close is counted', async () => {
    const transport = new McpTransportFake()
    const session = await transport.connect(INPUT)

    await session.close()

    expect(transport.closedSessions).toBe(1)
  })
})
