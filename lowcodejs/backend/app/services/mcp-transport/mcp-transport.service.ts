import type { JsonObject } from '@lowcodejs/shared'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js'
import {
  type JSONRPCMessage,
  JSONRPCMessageSchema,
  type Tool,
} from '@modelcontextprotocol/sdk/types.js'
import { Service } from 'fastify-decorators'
import type { Response } from 'undici'

import { HttpOutboundContract } from '#services/http-outbound/http-outbound.contract'

import type {
  McpListedTool,
  McpSession,
  McpTransportOpenInput,
} from './mcp-transport.contract'
import { McpTransportContract } from './mcp-transport.contract'

/** Cap of an MCP server response; above it the read stops. */
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024

/** Cap of a call to the MCP server, streaming included. */
const REQUEST_TIMEOUT_MS = 15_000

/**
 * The transport of a connection: a short-lived object the SDK `Client`
 * consumes, built only by the factory below (and by the outbound guard spec).
 */
export class NodeHttpTransport implements Transport {
  onclose?: () => void
  onerror?: (error: Error) => void
  onmessage?: (message: JSONRPCMessage) => void

  private readonly url: URL
  private readonly headers: Record<string, string>
  private readonly allowPrivate: boolean

  /**
   * `allowPrivate` says whether this target may be an internal address.
   *
   * The caller decides, and the rule is the same as `X-Access-Token`: only the
   * host the operator wrote in the **environment** `MCP_SERVER_URL` is
   * trusted (see `ChatSocketService.mcpSessionForwardAllowed`). The official
   * compose runs the MCP at `http://mcp:3000/mcp`, which is internal by construction,
   * so the guard cannot
   * simply refuse everything internal — it refuses what is internal
   * **and** is not the operator's server.
   */
  constructor(
    private readonly outbound: HttpOutboundContract,
    url: URL,
    headers: Record<string, string> = {},
    allowPrivate = false,
  ) {
    this.url = url
    this.headers = headers
    this.allowPrivate = allowPrivate
  }

  async start(): Promise<void> {}

  async send(message: JSONRPCMessage): Promise<void> {
    const isNotification = !('id' in message)
    if (isNotification) {
      // A notification has no response: fires and goes on, without holding `send`.
      void this.postNotification(message)
      return
    }
    const response = await this.post(message)
    if (response !== null && this.onmessage) {
      this.onmessage(response)
    }
  }

  close(): Promise<void> {
    this.onclose?.()
    return Promise.resolve()
  }

  private async postNotification(message: JSONRPCMessage): Promise<void> {
    try {
      await this.post(message)
    } catch (err) {
      let error = new Error(String(err))
      if (err instanceof Error) error = err
      this.onerror?.(error)
    }
  }

  /**
   * One event at a time from `text/event-stream`, with the same byte cap as the
   * JSON body: the remote server chooses when the stream ends, and without a cap
   * it also chose how much memory the process would spend.
   */
  private async consumeEventStream(response: Response): Promise<void> {
    if (!response.body) return

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let total = 0

    for (;;) {
      // The undici `ReadableStream` reads `any`; the `fetch` body is bytes.
      const read: { done: boolean; value?: unknown } = await reader.read()
      if (read.done) break
      const value = read.value
      if (!(value instanceof Uint8Array)) break

      total += value.byteLength
      if (total > MAX_RESPONSE_BYTES) {
        await reader.cancel()
        throw new Error(`Resposta do MCP maior que ${MAX_RESPONSE_BYTES} bytes`)
      }

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''

      let eventData = ''
      for (const line of lines) {
        if (line.startsWith('data: ')) {
          eventData += line.slice(6)
          continue
        }
        if (line.trim() === '' && eventData) {
          // The event comes from another process: it goes through the SDK own schema
          // before becoming a `JSONRPCMessage`, as in its transports.
          try {
            const message = JSONRPCMessageSchema.parse(JSON.parse(eventData))
            this.onmessage?.(message)
          } catch {
            /* ignore */
          }
          eventData = ''
        }
      }
    }
  }

  /**
   * `safeFetch`, not raw `node:http`.
   *
   * The **Setting** `MCP_SERVER_URL` is written through the Settings screen, and it was
   * the only outbound target of the backend that went through no guard at all:
   * whoever has MANAGE_SETTINGS pointed it to `http://169.254.169.254/` and the
   * server went to fetch the instance metadata, with the response body
   * coming back to the client in the socket error message. The guard resolves DNS
   * before connecting, connects only to the approved address, refuses an internal address
   * (see `allowPrivate`) and does not follow redirects blindly.
   */
  private async post(body: object): Promise<JSONRPCMessage | null> {
    const response = await this.outbound.safeFetch(
      this.url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          ...this.headers,
        },
        body: JSON.stringify(body),
      },
      // The port written in `MCP_SERVER_URL` applies to this origin.
      {
        allowPrivate: this.allowPrivate,
        trustDeclaredPort: true,
        timeoutMs: REQUEST_TIMEOUT_MS,
      },
    )

    const contentType = response.headers.get('content-type') ?? ''
    if (contentType.includes('text/event-stream')) {
      await this.consumeEventStream(response)
      return null
    }

    const text = await this.outbound.readTextWithin(
      response,
      MAX_RESPONSE_BYTES,
    )
    if (!text) return null

    try {
      return JSONRPCMessageSchema.parse(JSON.parse(text))
    } catch {
      throw new Error(`Resposta inválida do MCP: ${text.slice(0, 200)}`)
    }
  }
}

@Service()
export default class McpTransportService implements McpTransportContract {
  constructor(private readonly outbound: HttpOutboundContract) {}

  async connect(input: McpTransportOpenInput): Promise<McpSession> {
    const transport = new NodeHttpTransport(
      this.outbound,
      input.url,
      input.headers,
      input.allowPrivate,
    )
    const client = new Client({ name: 'lowcodejs-chat', version: '1.0.0' })
    await client.connect(transport)

    try {
      const { tools } = await client.listTools()
      return {
        tools: tools.map((tool) => this.listedTool(tool)),
        callTool: (name, args): Promise<string> =>
          this.callTool(client, name, args),
        close: (): Promise<void> => client.close(),
      }
    } catch (error) {
      // Connected and did not list: nobody receives the session to close it.
      await client.close()
      throw error
    }
  }

  /** The SDK tool in the chat format, without the fields it does not read. */
  private listedTool(tool: Tool): McpListedTool {
    return {
      name: tool.name,
      title: tool.title,
      description: tool.description,
      inputSchema: tool.inputSchema,
      annotations: tool.annotations,
    }
  }

  private async callTool(
    client: Client,
    name: string,
    args: JsonObject,
  ): Promise<string> {
    const result = await client.callTool({ name, arguments: args })

    const content: unknown = result.content
    if (!Array.isArray(content)) {
      // A response without `content` (the old protocol `toolResult`): its
      // JSON goes, not `[object Object]`.
      return JSON.stringify(result)
    }
    const items: unknown[] = content
    return items.map((item) => this.contentText(item)).join('')
  }

  /** A tool `content` block: the text, or the type between brackets. */
  private contentText(item: unknown): string {
    if (typeof item !== 'object' || item === null) return ''
    if (!('type' in item)) return ''
    if (item.type !== 'text') return `[${String(item.type)}]`
    if ('text' in item && typeof item.text === 'string') return item.text
    return ''
  }
}
