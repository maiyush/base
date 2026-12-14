import {
  CHAT_EVENT,
  LOGGER_ACTION_TYPE,
  LOGGER_OBJECT_TYPE,
} from '@lowcodejs/shared'
import type { JsonObject } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import type { Socket } from 'socket.io'

import { logger } from '#core/logger'
import { ErrorText } from '#exceptions/http.exception'
import type { LoggerRecordPayload } from '#services/logger/logger.service'
import LoggerService from '#services/logger/logger.service'
import type { McpSession } from '#services/mcp-transport/mcp-transport.contract'

export type McpToolCall = {
  readonly mcpSession: McpSession
  readonly toolName: string
  readonly toolArgs: JsonObject
  readonly socket: Socket
  readonly userId: string
}

/**
 * Execution of a tool discovered on the MCP server, with the audit log
 * it emits.
 *
 * Outside `LlmChatService`, which orchestrates the **conversation**: building the message,
 * choosing the provider, iterating until the final answer. Talking to the MCP server —
 * another process — is another subject. The MCP session and the socket arrive by
 * parameter; the `Logger` is a dependency, injected.
 */
@Service()
export default class McpToolExecutorService {
  constructor(private readonly logger: LoggerService) {}

  /**
   * MCP audit log in the background; the chat neither waits nor fails because
   * of it. Called with `void`; the error dies here in the console.
   */
  private async logMcp(payload: LoggerRecordPayload): Promise<void> {
    try {
      await this.logger.record(payload)
    } catch (err) {
      logger.error({ err }, '[MCP Log] create error:')
    }
  }

  /**
   * The **shape** of the tool argument: which fields came and how much they weigh.
   *
   * The log stored the whole `toolArgs`. The argument of an MCP tool is what the
   * person typed in the chat, rewrapped by the model — the body of a row
   * they are creating, the text of a comment, the password they pasted without thinking
   * — and the `logs` collection has a read screen open to any ADMINISTRATOR.
   * That is: the content of whoever talks to the assistant became administrator
   * reading, with the size chosen by the model.
   *
   * The audit needs to know **that** a tool ran, with which fields and at
   * whose request — not the value of each field. It is the same choice the result
   * path already made, storing `{ preview, length }` instead of the whole
   * return.
   *
   * The field names stay: they are the parameter declared by the tool
   * (`slug`, `tableSlug`, `rowId`), not user data.
   */
  private argumentShape(toolArgs: JsonObject): JsonObject {
    const serialized = JSON.stringify(toolArgs) ?? ''

    return {
      arguments: Object.keys(toolArgs).sort(),
      length: serialized.length,
    }
  }

  /** Runs the tool and returns the text of the result (or of the failure) to the LLM. */
  async execute(params: McpToolCall): Promise<string> {
    const { mcpSession, toolName, toolArgs, socket, userId } = params

    // The `emit` goes back to the socket of **whoever sent the message**, not to a
    // room: here the argument belongs to the author, and the screen shows what the
    // assistant is doing. What changes is the log, which belongs to other people.
    socket.emit(CHAT_EVENT.TOOL_CALL, { name: toolName, args: toolArgs })

    void this.logMcp({
      url: `mcp://${toolName}`,
      user: userId,
      action: LOGGER_ACTION_TYPE.AI_CALL,
      object: LOGGER_OBJECT_TYPE.AI_TOOL,
      object_id: toolName,
      content: this.argumentShape(toolArgs),
    })

    try {
      const contentStr = await mcpSession.callTool(toolName, toolArgs)

      let preview = contentStr
      if (contentStr.length > 150) preview = contentStr.slice(0, 150) + '...'

      socket.emit(CHAT_EVENT.TOOL_RESULT, { name: toolName, preview })

      void this.logMcp({
        url: `mcp://${toolName}/result`,
        user: userId,
        action: LOGGER_ACTION_TYPE.AI_RESPONSE,
        object: LOGGER_OBJECT_TYPE.AI_TOOL,
        object_id: toolName,
        content: { preview, length: contentStr.length },
      })

      return contentStr
    } catch (err) {
      const errorMsg = ErrorText.errorMessage(err)

      socket.emit(CHAT_EVENT.TOOL_ERROR, {
        name: toolName,
        message: errorMsg,
      })

      logger.error({ tool: toolName, detail: errorMsg }, '[MCP Log] tool_error')
      void this.logMcp({
        url: `mcp://${toolName}/error`,
        user: userId,
        action: LOGGER_ACTION_TYPE.AI_RESPONSE,
        object: LOGGER_OBJECT_TYPE.AI_TOOL,
        object_id: toolName,
        content: { error: errorMsg },
      })

      return errorMsg
    }
  }
}
