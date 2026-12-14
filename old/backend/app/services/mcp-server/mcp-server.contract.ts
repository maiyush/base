import type { IncomingMessage, ServerResponse } from 'node:http'

/** A tool as the MCP `tools/list` answer lists it. */
export type McpToolListing = {
  readonly name: string
  readonly description: string
  /** MCP spec, "Tool annotations": `readOnlyHint` separates read from write. */
  readonly annotations: {
    readonly readOnlyHint: boolean
    readonly destructiveHint?: boolean
  }
  readonly inputSchema: {
    type: 'object'
    properties: Record<string, unknown>
    required?: string[]
    additionalProperties: false
  }
}

/** The text block the MCP protocol returns as a tool result. */
export type McpToolResult = {
  content: Array<{ type: 'text'; text: string }>
  isError?: true
}

export type McpServeInput = {
  /** The raw Node request and response the SDK transport writes to. */
  readonly request: IncomingMessage
  readonly response: ServerResponse
  readonly body: unknown
  readonly tools: ReadonlyArray<McpToolListing>
  /** Runs one `tools/call`; protocol details stay behind this contract. */
  readonly call: (
    name: string,
    args: Record<string, unknown>,
  ) => Promise<McpToolResult>
  /** Tells the framework the response now belongs to the transport. */
  readonly hijack: () => void
}

/**
 * The MCP server side of the board: protocol, transport and the SDK types
 * live behind this contract, so the controller only maps tool calls to the
 * use-case (`backend.md` §5.3).
 */
export abstract class McpServerContract {
  abstract serve(input: McpServeInput): Promise<void>
}
