import { Service } from 'fastify-decorators'

import { HttpOutboundContract } from '#services/http-outbound/http-outbound.contract'
import LlmHttpService from '#services/llm-chat/internal/llm-http/llm-http.service'
import type {
  LlmChatCompletionResult,
  LlmChatMessage,
  LlmChatProvider,
  LlmChatTool,
} from '#services/llm-completion/llm-completion.contract'
import { Env } from '#start/env'

import type { OpenAiCompatConfig } from './openai-compat-provider.contract'
import { OpenAiCompatProviderContract } from './openai-compat-provider.contract'

/**
 * The slice of the OpenAI-compatible response this client reads. It is not the
 * full API schema: it is the read contract from here.
 */
type OpenAiToolCall = {
  id?: string
  function?: { name?: string; arguments?: string }
}

type OpenAiMessage = {
  role?: string
  content?: string | null
  tool_calls?: Array<OpenAiToolCall>
}

type OpenAiChoice = {
  message?: OpenAiMessage
  finish_reason?: string
}

type OpenAiRequestBody = {
  model: string
  messages: Array<LlmChatMessage>
  tools?: Array<LlmChatTool>
}

type OpenAiResponse = {
  choices?: Array<OpenAiChoice>
  error?: { message?: string }
}

@Service()
export default class OpenAiCompatProviderService implements OpenAiCompatProviderContract {
  constructor(
    private readonly outbound: HttpOutboundContract,
    private readonly llmHttp: LlmHttpService,
  ) {}

  private async postChatCompletions(
    config: OpenAiCompatConfig,
    body: OpenAiRequestBody,
  ): Promise<OpenAiResponse> {
    const base = config.baseUrl.replace(/\/$/, '')
    const url = `${base}/chat/completions`

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
      ...config.extraHeaders,
    }

    // `safeFetch`, not `fetch`: `LLM_BASE_URL` is written by whoever has
    // MANAGE_SETTINGS and carries the API key in the `Authorization` header. Without the
    // guard, pointing the base to one's own host hands over the key, and pointing it
    // to `169.254.169.254` makes the server fetch the instance metadata.
    const response = await this.outbound.safeFetch(
      url,
      { method: 'POST', headers, body: JSON.stringify(body) },
      // This adapter contract says "covers OpenAI, OpenRouter, Gemini and
      // Ollama", and Ollama runs at `http://localhost:11434`. The key exists for
      // that case and only for it; the default is false.
      // A model response takes tens of seconds: the default 15 s cap of
      // `safeFetch` would cut the conversation in the middle.
      // `trustDeclaredPort`: the port written in `LLM_BASE_URL` (Ollama at
      // `:11434`) applies to this origin without going into `OUTBOUND_ALLOWED_PORTS`.
      {
        allowPrivate: Env.LLM_ALLOW_PRIVATE_BASE_URL,
        trustDeclaredPort: true,
        timeoutMs: 120_000,
      },
    )

    return this.llmHttp.readJson<OpenAiResponse>(response, {
      invalid: 'Resposta inválida da API',
      status: 'API retornou',
      statusTextFallback: true,
    })
  }

  private parseOpenAiResponse(data: OpenAiResponse): LlmChatCompletionResult {
    const choices = data.choices
    if (!Array.isArray(choices) || !choices[0]) {
      throw new Error('Resposta da API sem choices')
    }
    const choice = choices[0]

    const msg = choice.message
    if (!msg || msg.role !== 'assistant') {
      throw new Error('Resposta inesperada: role não é assistant')
    }

    let finish = 'stop'
    if (choice.finish_reason) finish = String(choice.finish_reason)
    const toolCallsRaw = msg.tool_calls

    const assistantMessage: LlmChatMessage = {
      role: 'assistant',
      content: msg.content ?? null,
    }

    if (Array.isArray(toolCallsRaw) && toolCallsRaw.length > 0) {
      assistantMessage.tool_calls = toolCallsRaw.map((tc) => {
        const fn = tc.function
        return {
          id: String(tc.id ?? ''),
          type: 'function' as const,
          function: {
            name: String(fn?.name ?? ''),
            arguments: String(fn?.arguments ?? '{}'),
          },
        }
      })
      return { message: assistantMessage, finishReason: 'tool_calls' }
    }

    let finishReason: 'tool_calls' | 'stop' = 'stop'
    if (finish === 'tool_calls') finishReason = 'tool_calls'
    return { message: assistantMessage, finishReason }
  }
  create(config: OpenAiCompatConfig): LlmChatProvider {
    // Arrow function: `this` remains the service, which carries the
    // injected `outbound` that `postChatCompletions` uses.
    return {
      complete: async (params: {
        messages: Array<LlmChatMessage>
        tools?: Array<LlmChatTool>
      }): Promise<LlmChatCompletionResult> => {
        const body: OpenAiRequestBody = {
          model: config.model,
          messages: params.messages,
        }
        if (params.tools && params.tools.length > 0) {
          body.tools = params.tools
        }

        const data = await this.postChatCompletions(config, body)
        return this.parseOpenAiResponse(data)
      },
    }
  }
}
