import type { JsonObject } from '@lowcodejs/shared'

/** The target of an MCP transport and whether it may be internal. */
export type McpTransportOpenInput = {
  readonly url: URL
  readonly headers: Record<string, string>
  /**
   * Whether this target may be an internal address. The caller decides
   * (see `ChatSocketService.mcpSessionForwardAllowed`).
   */
  readonly allowPrivate: boolean
}

/** Object JSON Schema: the shape MCP uses to declare arguments. */
export type JsonSchemaObject = {
  type: 'object'
  properties?: { [name: string]: object }
  required?: Array<string>
}

/** The hints the server gives about a tool (`ToolAnnotations`). */
export type McpToolAnnotations = {
  readonly title?: string
  readonly readOnlyHint?: boolean
  readonly destructiveHint?: boolean
  readonly idempotentHint?: boolean
  readonly openWorldHint?: boolean
}

/** A tool as the MCP server `tools/list` declares it. */
export type McpListedTool = {
  readonly name: string
  readonly title?: string
  readonly description?: string
  readonly inputSchema: JsonSchemaObject
  readonly annotations?: McpToolAnnotations
}

/** An open connection to the MCP server, with the tools already listed. */
export type McpSession = {
  readonly tools: ReadonlyArray<McpListedTool>
  /**
   * Runs the tool and returns the result text, for the LLM: a text
   * block as it came, another type between brackets. A network or server failure
   * throws, and the caller returns the message to the model.
   */
  callTool(name: string, args: JsonObject): Promise<string>
  close(): Promise<void>
}

/**
 * The MCP client: the only network path to the MCP server, which is another
 * process. It speaks the chat language (`McpSession`); the SDK `Client` and `Transport`
 * stay in the adapter (`backend.md` §5.3).
 */
export abstract class McpTransportContract {
  /** Connects, lists the tools and returns the open session. */
  abstract connect(input: McpTransportOpenInput): Promise<McpSession>
}
