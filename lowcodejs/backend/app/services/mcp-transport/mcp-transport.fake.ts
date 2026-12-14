import type { JsonObject } from '@lowcodejs/shared'

import type {
  McpListedTool,
  McpSession,
  McpTransportOpenInput,
} from './mcp-transport.contract'
import { McpTransportContract } from './mcp-transport.contract'

type McpToolCall = { readonly name: string; readonly args: JsonObject }

/**
 * In-memory MCP client for unit specs (`domain.md` §10): no SDK, no network.
 * `connect` keeps the destination in `connections` and opens a session that
 * lists `tools`; `callTool` keeps the call in `calls` and answers the text the
 * spec put in `results` (or throws for a name in `failing`, like a server
 * error), and `close` counts in `closedSessions`.
 */
export class McpTransportFake extends McpTransportContract {
  readonly connections: McpTransportOpenInput[] = []
  readonly calls: McpToolCall[] = []
  readonly results = new Map<string, string>()
  readonly failing = new Set<string>()
  tools: ReadonlyArray<McpListedTool> = []
  /** Destination refused, like an unreachable or blocked server. */
  refuse = false
  closedSessions = 0

  connect(input: McpTransportOpenInput): Promise<McpSession> {
    if (this.refuse)
      return Promise.reject(new Error(`MCP connect refused: ${input.url.href}`))
    this.connections.push(input)
    return Promise.resolve({
      tools: this.tools,
      callTool: (name, args) => this.callTool(name, args),
      close: () => {
        this.closedSessions += 1
        return Promise.resolve()
      },
    })
  }

  private callTool(name: string, args: JsonObject): Promise<string> {
    this.calls.push({ name, args })
    if (this.failing.has(name))
      return Promise.reject(new Error(`MCP tool failed: ${name}`))
    return Promise.resolve(this.results.get(name) ?? '')
  }
}
