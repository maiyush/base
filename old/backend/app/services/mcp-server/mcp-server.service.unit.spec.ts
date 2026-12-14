import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'

import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it, vi } from 'vitest'

import McpServerService from './mcp-server.service'

describe('McpServerService.serve', () => {
  it('answers the API error envelope when the transport fails before writing', async () => {
    const request = new IncomingMessage(new Socket())
    const response = new ServerResponse(request)
    const end = vi.spyOn(response, 'end').mockReturnValue(response)

    const server = configureServiceTest({ service: McpServerService })
    await server.serve({
      request,
      response,
      body: {},
      tools: [],
      call: async () => ({ content: [] }),
      hijack: () => {
        throw new Error('hijack refused')
      },
    })

    expect(response.statusCode).toBe(500)
    expect(JSON.parse(String(end.mock.calls[0]?.[0] ?? '{}'))).toEqual({
      message: 'Falha no transporte MCP',
      status: 500,
      code: 'SERVER_ERROR',
    })
  })
})
