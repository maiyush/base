import type { JsonObject, JsonValue } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { HttpOutboundContract } from '#services/http-outbound/http-outbound.contract'
import LlmHttpService from '#services/llm-chat/internal/llm-http/llm-http.service'
import type {
  LlmChatCompletionResult,
  LlmChatMessage,
  LlmChatProvider,
  LlmChatTool,
} from '#services/llm-completion/llm-completion.contract'
import type { JsonSchemaObject } from '#services/mcp-transport/mcp-transport.contract'

import type { ClaudeConfig } from './claude-provider.contract'
import { ClaudeProviderContract } from './claude-provider.contract'

const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages'
const ANTHROPIC_VERSION = '2023-06-01'

/** Cap of a call to Anthropic. The same as the OpenAI-compat adapter. */
const ANTHROPIC_TIMEOUT_MS = 120_000

/**
 * The slice of the Anthropic response this client reads. It is not the full
 * API schema: it is the read contract from here, and the rest of the body keeps
 * arriving untouched.
 */
type ClaudeContentBlock = {
  type?: string
  text?: string
  id?: string
  name?: string
  input?: JsonValue
}

type ClaudeTool = {
  name: string
  description: string
  input_schema: JsonSchemaObject
}

type ClaudeRequestBody = {
  model: string
  max_tokens: number
  messages: Array<JsonObject>
  system?: string
  tools?: Array<ClaudeTool>
}

type ClaudeResponse = {
  content?: Array<ClaudeContentBlock>
  stop_reason?: string
  error?: { message?: string }
}

@Service()
export default class ClaudeProviderService implements ClaudeProviderContract {
  constructor(
    private readonly outbound: HttpOutboundContract,
    private readonly llmHttp: LlmHttpService,
  ) {}

  private toAnthropicMessages(messages: Array<LlmChatMessage>): {
    system: string | undefined
    messages: Array<JsonObject>
  } {
    let system: string | undefined
    const out: Array<JsonObject> = []

    // Dispatch table by role. Each entry receives the current index and
    // returns the index of the last item it consumed; only `tool` advances the cursor,
    // because it groups consecutive tool_results into a single `user` message
    // (Anthropic requires one `user` block per tools round).
    const APPEND_BY_ROLE = {
      system: (msg: LlmChatMessage, index: number) => {
        if (msg.role !== 'system') return index
        system = msg.content
        return index
      },

      user: (msg: LlmChatMessage, index: number) => {
        if (msg.role !== 'user') return index

        if (typeof msg.content === 'string') {
          out.push({ role: 'user', content: msg.content })
          return index
        }

        const blocks = msg.content.map((part) => {
          if (part.type === 'text') {
            return { type: 'text', text: part.text }
          }
          const dataUri = part.image_url.url
          const match = /^data:([^;]+);base64,(.+)$/.exec(dataUri)
          if (match) {
            return {
              type: 'image',
              source: {
                type: 'base64',
                media_type: match[1],
                data: match[2],
              },
            }
          }
          return { type: 'text', text: '[imagem]' }
        })
        out.push({ role: 'user', content: blocks })
        return index
      },

      assistant: (msg: LlmChatMessage, index: number) => {
        if (msg.role !== 'assistant') return index

        const blocks: Array<JsonObject> = []
        if (msg.content) {
          blocks.push({ type: 'text', text: msg.content })
        }
        if (msg.tool_calls) {
          for (const tc of msg.tool_calls) {
            const input = this.llmHttp.parseToolArgs(tc.function.arguments)
            blocks.push({
              type: 'tool_use',
              id: tc.id,
              name: tc.function.name,
              input,
            })
          }
        }
        out.push({ role: 'assistant', content: blocks })
        return index
      },

      tool: (msg: LlmChatMessage, index: number) => {
        if (msg.role !== 'tool') return index

        const blocks: Array<JsonObject> = [
          {
            type: 'tool_result',
            tool_use_id: msg.tool_call_id,
            content: msg.content,
          },
        ]

        let cursor = index
        while (cursor + 1 < messages.length) {
          const next = messages[cursor + 1]
          if (!next || next.role !== 'tool') break
          cursor++
          blocks.push({
            type: 'tool_result',
            tool_use_id: next.tool_call_id,
            content: next.content,
          })
        }

        out.push({ role: 'user', content: blocks })
        return cursor
      },
    } as const

    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i]
      if (!msg) continue
      i = APPEND_BY_ROLE[msg.role](msg, i)
    }

    return { system, messages: out }
  }

  private toAnthropicTools(tools: Array<LlmChatTool>): Array<ClaudeTool> {
    return tools.map((t) => ({
      name: t.function.name,
      description: t.function.description,
      input_schema: t.function.parameters,
    }))
  }

  private parseClaudeResponse(data: ClaudeResponse): LlmChatCompletionResult {
    const content = data.content
    if (!Array.isArray(content)) {
      throw new Error('Resposta Anthropic sem content')
    }

    let text = ''
    const assistantMessage: Extract<LlmChatMessage, { role: 'assistant' }> = {
      role: 'assistant',
      content: null,
    }
    const toolCallList: NonNullable<
      Extract<LlmChatMessage, { role: 'assistant' }>['tool_calls']
    > = []

    for (const block of content) {
      if (block.type === 'text') {
        text += String(block.text ?? '')
      }
      if (block.type === 'tool_use') {
        toolCallList.push({
          id: String(block.id ?? ''),
          type: 'function',
          function: {
            name: String(block.name ?? ''),
            arguments: JSON.stringify(block.input ?? {}),
          },
        })
      }
    }

    assistantMessage.content = text || null
    if (toolCallList.length > 0) {
      assistantMessage.tool_calls = toolCallList
    }

    const stopReason = data.stop_reason
    if (stopReason === 'tool_use' && toolCallList.length > 0) {
      return { message: assistantMessage, finishReason: 'tool_calls' }
    }

    return { message: assistantMessage, finishReason: 'stop' }
  }

  create(config: ClaudeConfig): LlmChatProvider {
    // An arrow, not an object method: the `this` is the adapter's, which has the
    // injected dependencies.
    return {
      complete: async (params: {
        messages: Array<LlmChatMessage>
        tools?: Array<LlmChatTool>
      }): Promise<LlmChatCompletionResult> => {
        const { system, messages } = this.toAnthropicMessages(params.messages)

        const body: ClaudeRequestBody = {
          model: config.model,
          max_tokens: 4096,
          messages,
        }
        if (system) body.system = system
        if (params.tools && params.tools.length > 0) {
          body.tools = this.toAnthropicTools(params.tools)
        }

        // `safeFetch`, not `fetch`: what was missing here was the **time
        // cap**. With no `signal` at all, a connection Anthropic accepts and
        // does not answer holds the chat message indefinitely -- and the socket
        // turn along with it. The sibling adapter
        // (`openai-compat-provider`) already called with `timeoutMs: 120_000`; the
        // two now speak the same language, and the outbound guard comes as a
        // bonus.
        const response = await this.outbound.safeFetch(
          ANTHROPIC_API_URL,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': config.apiKey,
              'anthropic-version': ANTHROPIC_VERSION,
            },
            body: JSON.stringify(body),
          },
          { timeoutMs: ANTHROPIC_TIMEOUT_MS },
        )

        const data = await this.llmHttp.readJson<ClaudeResponse>(response, {
          invalid: 'Resposta inválida da Anthropic',
          status: 'Anthropic API',
          statusTextFallback: false,
        })

        return this.parseClaudeResponse(data)
      },
    }
  }
}
