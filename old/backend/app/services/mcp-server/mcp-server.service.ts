import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'

import type { McpServeInput } from './mcp-server.contract'
import { McpServerContract } from './mcp-server.contract'

/**
 * **Stateless, one server per request.** The session transport keeps the
 * connection and history in process memory; this API runs in a container that
 * scales and restarts, so an in-memory session would outlive the client and
 * die on deploy. Each POST builds server and transport, answers and closes —
 * the mode the SDK itself provides (`sessionIdGenerator: undefined`) and what
 * the Claude Code HTTP client expects.
 *
 * **`enableJsonResponse`** swaps the SSE stream for a single JSON answer: the
 * tools answer and finish, and a stream held open behind the proxy would only
 * add a timeout path.
 */
@Service()
export default class McpServerService implements McpServerContract {
  async serve(input: McpServeInput): Promise<void> {
    const server = new Server(
      { name: 'lowcodejs-kanban', version: '1.0.0' },
      { capabilities: { tools: {} } },
    )

    server.setRequestHandler(ListToolsRequestSchema, () => ({
      tools: input.tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        annotations: tool.annotations,
        inputSchema: tool.inputSchema,
      })),
    }))

    server.setRequestHandler(CallToolRequestSchema, async (call) => {
      let args: Record<string, unknown> = {}
      if (call.params.arguments && typeof call.params.arguments === 'object') {
        args = { ...call.params.arguments }
      }
      return input.call(call.params.name, args)
    })

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    })

    try {
      await server.connect(transport)

      // The transport writes to the raw Node response. Without the hijack the
      // framework's `onSend` hooks would serialize over what the SDK wrote.
      input.hijack()

      await transport.handleRequest(input.request, input.response, input.body)
    } catch (error) {
      logger.error({ err: error }, '[mcp > handle][error]')

      // The kernel error handler does not reach here: the hijack handed the
      // response to the SDK, so the failure is written by hand, in the same
      // `{ message, status, code }` shape as the rest of the API.
      if (!input.response.headersSent) {
        input.response.writeHead(500, { 'content-type': 'application/json' })
        input.response.end(
          JSON.stringify({
            message: 'Falha no transporte MCP',
            status: 500,
            code: 'SERVER_ERROR',
          }),
        )
      }
    } finally {
      await transport.close()
      await server.close()
    }
  }
}
