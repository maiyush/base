import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { TOOLS } from '#features/workspace/_shared.mcp-tools'
import { AiAccessMiddleware } from '#middleware/ai-access.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import type { McpToolResult } from '#services/mcp-server/mcp-server.contract'
import { McpServerContract } from '#services/mcp-server/mcp-server.contract'
import { LIMITER } from '#start/limiter'

import WorkspaceAiAccessMcpUseCase from './mcp.use-case'

/**
 * The board's MCP endpoint. Protocol and transport (stateless, one server
 * per request, single JSON response) stay in `McpServerContract`; here
 * only the tool call becomes a use-case.
 *
 * There is no `GET /mcp` nor `DELETE /mcp` route on purpose: both only make
 * sense with a session.
 */
@Controller({ route: 'mcp' })
export default class WorkspaceAiAccessMcpController {
  constructor(
    private readonly mcpServer: McpServerContract,
    private readonly useCase: WorkspaceAiAccessMcpUseCase = getInstanceByToken(
      WorkspaceAiAccessMcpUseCase,
    ),
  ) {}

  /**
   * A tool error comes back as a **result with `isError`**, and not as a protocol
   * error: the agent needs to read the message to correct itself ("that column
   * does not exist", "you cannot edit this card"). A protocol error it can only
   * report.
   */
  private failure(message: string, code: string): McpToolResult {
    return {
      content: [{ type: 'text', text: `${code}: ${message}` }],
      isError: true,
    }
  }

  private ok(payload: unknown): McpToolResult {
    return {
      content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    }
  }

  @POST({
    url: '/',
    options: {
      // A route without a session: whoever has the URL hits it all day long, and each
      // attempt costs a hash and a query. The quota is per ip, as in the
      // other anonymous routes; the 256-bit secret is not guessable, what
      // is contained here is the volume.
      onRequest: [
        RateLimitMiddleware.hook(LIMITER.mcp),
        AiAccessMiddleware.hook(),
      ],
      // `hide`: the body and the response are JSON-RPC, and whoever serializes them is the
      // SDK transport writing straight to the socket (`hijack`). The OpenAPI
      // document describes REST, so the route stays out of it. `SCHEMAS` goes in
      // anyway because it is through it that `authz:check` sees the route — without
      // that the `AiAccess` guard here would stay out of the baseline.
      schema: { ...SCHEMAS['POST /mcp'], hide: true },
    },
  })
  async handle(request: FastifyRequest, response: FastifyReply): Promise<void> {
    await this.mcpServer.serve({
      request: request.raw,
      response: response.raw,
      body: request.body,
      tools: TOOLS,
      call: (name, args) => this.call(request, name, args),
      hijack: () => {
        response.hijack()
      },
    })
  }

  private async call(
    request: FastifyRequest,
    name: string,
    args: Record<string, unknown>,
  ): Promise<McpToolResult> {
    const access = request.aiAccess

    if (!access) {
      return this.failure(
        'Credencial de agente inválida',
        'AUTHENTICATION_REQUIRED',
      )
    }

    // The unexpected failure already comes back as the use-case's generic `Left`: the agent
    // does not receive the raw message, which usually carries a collection name, a
    // file path and a piece of a query.
    const result = await this.useCase.execute(
      name,
      args,
      access,
      request.locale,
    )

    if (result.isLeft()) {
      return this.failure(result.value.message, result.value.code)
    }

    return this.ok(result.value)
  }
}
