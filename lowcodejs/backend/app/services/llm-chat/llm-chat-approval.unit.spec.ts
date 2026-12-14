import { AI_LLM_PROVIDER, CHAT_EVENT } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import type { Socket } from 'socket.io'
import { describe, expect, it, vi } from 'vitest'

import { ErrorLogMemoryRepository } from '#repositories/error-log/error-log.memory.repository'
import { LoggerMemoryRepository } from '#repositories/logger/logger.memory.repository'
import HttpOutboundService from '#services/http-outbound/http-outbound.service'
import { ClaudeProviderContract } from '#services/llm-chat/internal/claude-provider/claude-provider.contract'
import LlmHttpService from '#services/llm-chat/internal/llm-http/llm-http.service'
import McpToolApprovalService, {
  TOOL_PROPOSAL_TIMEOUT_MS,
} from '#services/llm-chat/internal/mcp-tool-approval/mcp-tool-approval.service'
import McpToolExecutorService from '#services/llm-chat/internal/mcp-tool-executor/mcp-tool-executor.service'
import { OpenAiCompatProviderContract } from '#services/llm-chat/internal/openai-compat-provider/openai-compat-provider.contract'
import LlmChatService from '#services/llm-chat/llm-chat.service'
import type {
  LlmChatCompletionResult,
  LlmChatMessage,
  LlmChatProvider,
} from '#services/llm-completion/llm-completion.contract'
import LoggerService from '#services/logger/logger.service'
import type {
  McpListedTool,
  McpSession,
} from '#services/mcp-transport/mcp-transport.contract'
import { provide } from '#tests/di-fixtures'
import { connectedSocket } from '#tests/socket-fixtures'

/**
 * The chat loop with both boundaries doubled -- the LLM provider and the
 * MCP client -- and the rest real: classifier, proposal through the socket and
 * executor. `docs/DECISIONS.md` #37: a read runs directly, a write waits for the
 * user; approved it runs, refused or expired it does not.
 */
const TOOLS: Array<McpListedTool> = [
  {
    name: 'rows_list',
    inputSchema: { type: 'object' },
    annotations: { readOnlyHint: true },
  },
  { name: 'rows_create', inputSchema: { type: 'object' } },
]

/** The provider asks for the tool in the first round and answers in the second. */
function scriptedProvider(toolName: string): {
  provider: LlmChatProvider
  seen: Array<Array<LlmChatMessage>>
} {
  const seen: Array<Array<LlmChatMessage>> = []
  const replies: Array<LlmChatCompletionResult> = [
    {
      finishReason: 'tool_calls',
      message: {
        role: 'assistant',
        content: null,
        tool_calls: [
          {
            id: 'call-1',
            type: 'function',
            function: { name: toolName, arguments: '{"tableSlug":"clientes"}' },
          },
        ],
      },
    },
    { finishReason: 'stop', message: { role: 'assistant', content: 'done' } },
  ]

  return {
    seen,
    provider: {
      complete: async ({ messages }): Promise<LlmChatCompletionResult> => {
        seen.push([...messages])
        const next = replies.shift()
        if (!next) throw new Error('[spec] provider called too many times')
        return next
      },
    },
  }
}

function build(provider: LlmChatProvider): LlmChatService {
  const executor = configureServiceTest({
    service: McpToolExecutorService,
    mocks: [
      provide(
        LoggerService,
        new LoggerService(
          new LoggerMemoryRepository(),
          new ErrorLogMemoryRepository(),
        ),
      ),
    ],
  })

  return configureServiceTest({
    service: LlmChatService,
    mocks: [
      provide(OpenAiCompatProviderContract, {
        create: (): LlmChatProvider => provider,
      }),
      provide(ClaudeProviderContract, {}),
      provide(LlmHttpService, new LlmHttpService(new HttpOutboundService())),
      provide(McpToolExecutorService, executor),
      provide(
        McpToolApprovalService,
        configureServiceTest({ service: McpToolApprovalService }),
      ),
    ],
  })
}

function mcpClient(): {
  client: McpSession
  callTool: ReturnType<typeof vi.fn>
} {
  const callTool = vi.fn().mockResolvedValue('tool-ran')
  const client: McpSession = { tools: TOOLS, callTool, close: vi.fn() }
  return { client, callTool }
}

async function run(
  toolName: string,
  socket: Socket,
  client: McpSession,
  provider: LlmChatProvider,
): Promise<{ reply: string }> {
  return build(provider).complete({
    llmConfig: {
      provider: AI_LLM_PROVIDER.OPENAI,
      apiKey: 'key',
      model: 'gpt',
      baseUrl: null,
      isConfigured: true,
    },
    messages: [],
    mcpSession: client,
    mcpTools: TOOLS,
    socket,
    userId: 'user-1',
    userInput: `use ${toolName}`,
  })
}

/** The `id` of the emitted proposal, read without asserting the payload type. */
function proposalIdFrom(
  emitted: Array<{ event: string; payload: unknown }>,
): string | null {
  const payload = emitted.find(
    (item) => item.event === CHAT_EVENT.TOOL_PROPOSAL,
  )?.payload
  if (typeof payload !== 'object' || payload === null) return null
  if (!('id' in payload) || typeof payload.id !== 'string') return null
  return payload.id
}

/** The tool result the model read in the second round. */
function toolResultSeen(seen: Array<Array<LlmChatMessage>>): string {
  const tool = seen[1]?.find((message) => message.role === 'tool')
  if (tool?.role !== 'tool') return ''
  return tool.content
}

describe('LlmChatService.complete > confirmation of writes', () => {
  it('runs a read-only tool directly, without a proposal', async () => {
    const { socket, emitted } = await connectedSocket()
    const { client, callTool } = mcpClient()
    const { provider, seen } = scriptedProvider('rows_list')

    const result = await run('rows_list', socket, client, provider)

    expect(result.reply).toBe('done')
    expect(callTool).toHaveBeenCalledTimes(1)
    expect(toolResultSeen(seen)).toBe('tool-ran')
    expect(emitted().map((item) => item.event)).not.toContain(
      CHAT_EVENT.TOOL_PROPOSAL,
    )
  })

  it('holds a write until approval, then runs it', async () => {
    const { socket, emitted, send } = await connectedSocket()
    const { client, callTool } = mcpClient()
    const { provider, seen } = scriptedProvider('rows_create')

    const result = run('rows_create', socket, client, provider)

    await vi.waitFor(() => {
      expect(proposalIdFrom(emitted())).not.toBeNull()
    })
    expect(callTool).not.toHaveBeenCalled()

    send(CHAT_EVENT.TOOL_DECISION, {
      id: proposalIdFrom(emitted()),
      decision: 'approve',
    })

    await expect(result).resolves.toMatchObject({ reply: 'done' })
    expect(callTool).toHaveBeenCalledWith('rows_create', {
      tableSlug: 'clientes',
    })
    expect(toolResultSeen(seen)).toBe('tool-ran')
  })

  it('does not run a rejected write and tells the model', async () => {
    const { socket, emitted, send } = await connectedSocket()
    const { client, callTool } = mcpClient()
    const { provider, seen } = scriptedProvider('rows_create')

    const result = run('rows_create', socket, client, provider)

    await vi.waitFor(() => {
      expect(proposalIdFrom(emitted())).not.toBeNull()
    })
    send(CHAT_EVENT.TOOL_DECISION, {
      id: proposalIdFrom(emitted()),
      decision: 'reject',
    })

    await expect(result).resolves.toMatchObject({ reply: 'done' })
    expect(callTool).not.toHaveBeenCalled()
    expect(toolResultSeen(seen)).toContain('rejected')
  })

  it('does not run an expired write', async () => {
    const { socket, emitted } = await connectedSocket()
    const { client, callTool } = mcpClient()
    const { provider, seen } = scriptedProvider('rows_create')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })

    try {
      const result = run('rows_create', socket, client, provider)

      await vi.waitFor(() => {
        expect(proposalIdFrom(emitted())).not.toBeNull()
      })
      vi.advanceTimersByTime(TOOL_PROPOSAL_TIMEOUT_MS)

      await expect(result).resolves.toMatchObject({ reply: 'done' })
    } finally {
      vi.useRealTimers()
    }

    expect(callTool).not.toHaveBeenCalled()
    expect(toolResultSeen(seen)).toContain('did not confirm')
  })

  it('asks for confirmation of a tool missing from tools/list', async () => {
    const { socket, emitted, send } = await connectedSocket()
    const { client, callTool } = mcpClient()
    const { provider } = scriptedProvider('rows_invented')

    const result = run('rows_invented', socket, client, provider)

    await vi.waitFor(() => {
      expect(proposalIdFrom(emitted())).not.toBeNull()
    })
    send(CHAT_EVENT.TOOL_DECISION, {
      id: proposalIdFrom(emitted()),
      decision: 'reject',
    })

    await result
    expect(callTool).not.toHaveBeenCalled()
  })
})
