import { CHAT_EVENT, AI_LLM_PROVIDER } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import type { Socket } from 'socket.io'

import { ClaudeProviderContract } from '#services/llm-chat/internal/claude-provider/claude-provider.contract'
import LlmHttpService from '#services/llm-chat/internal/llm-http/llm-http.service'
import { OpenAiCompatProviderContract } from '#services/llm-chat/internal/openai-compat-provider/openai-compat-provider.contract'
import type {
  LlmToolCall,
  LlmChatMessage,
  LlmChatTool,
  LlmChatProvider,
} from '#services/llm-completion/llm-completion.contract'
import type { ResolvedLlmConfig } from '#services/llm-config/llm-config.service'
import type { McpSession } from '#services/mcp-transport/mcp-transport.contract'
import type { McpListedTool } from '#services/mcp-transport/mcp-transport.contract'

import type { McpToolProposalOutcome } from './internal/mcp-tool-approval/mcp-tool-approval.service'
import McpToolApprovalService from './internal/mcp-tool-approval/mcp-tool-approval.service'
import McpToolExecutorService from './internal/mcp-tool-executor/mcp-tool-executor.service'

/** Attachment sent along with the user message. */
export type FileData = {
  type: 'image' | 'pdf'
  filename: string
  content_type?: string
  data_uri?: string
  extracted_text?: string
  page_count?: number
}

export type ChatCompletionParams = {
  readonly llmConfig: ResolvedLlmConfig
  readonly messages: Array<LlmChatMessage>
  readonly mcpSession: McpSession
  readonly mcpTools: ReadonlyArray<McpListedTool>
  readonly socket: Socket
  readonly userId: string
  readonly userInput: string
  readonly file?: FileData
}

export type ChatCompletionResult = {
  readonly messages: Array<LlmChatMessage>
  readonly reply: string
}

const OPENAI_BASE = 'https://api.openai.com/v1'

const OPENROUTER_BASE = 'https://openrouter.ai/api/v1'

const GEMINI_OPENAI_BASE =
  'https://generativelanguage.googleapis.com/v1beta/openai'

/**
 * The tool result the model reads when the write did not run. In
 * English, like the system prompt: it is an instruction to the model, not screen text.
 */
const NOT_EXECUTED_RESULT = {
  rejected:
    'The user rejected this action in the app. It was NOT executed. Do not retry it unless the user asks again.',
  expired:
    'The user did not confirm this action in time. It was NOT executed. Ask the user before trying again.',
} as const satisfies Record<Exclude<McpToolProposalOutcome, 'approved'>, string>

/**
 * Conversation loop with the LLM: builds the user message, calls the provider,
 * runs the MCP tools it asks for and repeats until the final answer or the
 * round cap. A read tool runs directly; a write one only runs
 * after the user approves the proposal on screen (`docs/DECISIONS.md` #37).
 */
@Service()
export default class LlmChatService {
  private buildUserMessage(userInput: string, file?: FileData): LlmChatMessage {
    if (!file) {
      return { role: 'user', content: userInput }
    }

    const filename = file.filename || 'arquivo'

    if (file.type === 'image' && file.data_uri) {
      const parts: Array<
        | { type: 'text'; text: string }
        | { type: 'image_url'; image_url: { url: string } }
      > = []
      if (userInput) {
        parts.push({ type: 'text', text: userInput })
      } else {
        parts.push({
          type: 'text',
          text: `Transcreva e descreva detalhadamente o conteúdo desta imagem (${filename}):`,
        })
      }
      parts.push({ type: 'image_url', image_url: { url: file.data_uri } })
      return { role: 'user', content: parts }
    }

    if (file.type === 'pdf') {
      const extracted = file.extracted_text || ''
      const pageCount = file.page_count || 0
      const prompt = userInput || 'Transcreva e analise o conteúdo deste PDF:'
      const fullContent = `${prompt}\n\nPDF: ${filename} (${pageCount} página(s))\n\n${extracted}`
      return { role: 'user', content: fullContent }
    }

    return { role: 'user', content: userInput }
  }

  private buildLlmTools(
    mcpTools: ReadonlyArray<McpListedTool>,
  ): Array<LlmChatTool> | undefined {
    if (mcpTools.length === 0) return undefined
    return mcpTools.map((tool) => ({
      type: 'function' as const,
      function: {
        name: tool.name,
        description: tool.description || '',
        parameters: tool.inputSchema || {
          type: 'object',
          properties: {},
        },
      },
    }))
  }

  constructor(
    private readonly claude: ClaudeProviderContract,
    private readonly openAiCompat: OpenAiCompatProviderContract,
    private readonly mcpTool: McpToolExecutorService,
    private readonly llmHttp: LlmHttpService,
    private readonly approval: McpToolApprovalService,
  ) {}

  /**
   * A tool call from the model, and the text that goes back to it.
   *
   * A read (`readOnlyHint: true` in `tools/list`) runs directly. A write becomes a
   * proposal and waits for the user (`docs/DECISIONS.md` #37): approved it runs,
   * refused or expired it tells the model nothing was done.
   */
  private async runToolCall(
    toolCall: LlmToolCall,
    params: ChatCompletionParams,
  ): Promise<string> {
    const { mcpSession, mcpTools, socket, userId } = params
    const toolName = toolCall.function.name
    const toolArgs = this.llmHttp.parseToolArgs(toolCall.function.arguments)
    const tool = mcpTools.find((item) => item.name === toolName)

    if (!this.approval.isReadOnly(tool)) {
      const outcome = await this.approval.propose({
        socket,
        toolName,
        toolArgs,
        tool,
      })
      if (outcome !== 'approved') return NOT_EXECUTED_RESULT[outcome]
    }

    return this.mcpTool.execute({
      mcpSession,
      toolName,
      toolArgs,
      socket,
      userId,
    })
  }

  // The caller already blocked `isConfigured` (key for the paid providers, base URL
  // for Ollama). A missing value here is a caller defect, not user
  // input: throws instead of sending `null` to the provider.
  private required(value: string | null, field: string): string {
    if (!value) {
      throw new Error(`[chat > llm-chat][error]: ${field} ausente no provider`)
    }
    return value
  }

  /** Concrete provider for the resolved config. */
  providerFor(config: ResolvedLlmConfig): LlmChatProvider {
    const { provider, apiKey, model, baseUrl } = config

    // Dispatch table by provider. Built per call because each entry
    // closes over `config` and over `this` (DI deps).
    const PROVIDERS = {
      [AI_LLM_PROVIDER.OPENAI]: () =>
        this.openAiCompat.create({
          baseUrl: OPENAI_BASE,
          apiKey: this.required(apiKey, 'apiKey'),
          model,
        }),
      [AI_LLM_PROVIDER.CLAUDE]: () =>
        this.claude.create({
          apiKey: this.required(apiKey, 'apiKey'),
          model,
        }),
      [AI_LLM_PROVIDER.OPENROUTER]: () =>
        this.openAiCompat.create({
          baseUrl: OPENROUTER_BASE,
          apiKey: this.required(apiKey, 'apiKey'),
          model,
          extraHeaders: {
            'HTTP-Referer': 'https://lowcodejs.org',
            'X-Title': 'LowCodeJS',
          },
        }),
      [AI_LLM_PROVIDER.OLLAMA]: () =>
        this.openAiCompat.create({
          baseUrl: this.required(baseUrl, 'baseUrl'),
          apiKey: apiKey?.trim() || 'ollama',
          model,
        }),
      [AI_LLM_PROVIDER.GEMINI]: () =>
        this.openAiCompat.create({
          baseUrl: GEMINI_OPENAI_BASE,
          apiKey: this.required(apiKey, 'apiKey'),
          model,
        }),
    } as const

    return PROVIDERS[provider]()
  }

  async complete(params: ChatCompletionParams): Promise<ChatCompletionResult> {
    const { llmConfig, messages, mcpTools, socket, userInput, file } = params

    const trimmed = userInput.trim()
    if (!trimmed && !file) {
      return { messages, reply: '' }
    }

    messages.push(this.buildUserMessage(trimmed, file))

    const provider = this.providerFor(llmConfig)
    const tools = this.buildLlmTools(mcpTools)

    const MAX_TOOL_ROUNDS = 25
    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      socket.emit(CHAT_EVENT.THINKING)

      const result = await provider.complete({ messages, tools })
      const msg = result.message
      messages.push(msg)

      if (msg.role !== 'assistant') {
        return { messages, reply: '' }
      }

      if (
        result.finishReason !== 'tool_calls' ||
        !msg.tool_calls ||
        msg.tool_calls.length === 0
      ) {
        return { messages, reply: msg.content ?? '' }
      }

      for (const toolCall of msg.tool_calls) {
        const contentStr = await this.runToolCall(toolCall, params)

        messages.push({
          role: 'tool',
          tool_call_id: toolCall.id,
          content: contentStr,
        })
      }
    }

    const last = messages[messages.length - 1]
    if (last?.role === 'assistant' && last.content) {
      return { messages, reply: last.content }
    }

    throw new Error(
      'Limite de chamadas de ferramentas do assistente atingido. Tente uma pergunta mais simples.',
    )
  }
}
