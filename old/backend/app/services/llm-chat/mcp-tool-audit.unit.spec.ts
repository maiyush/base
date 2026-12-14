import type { Logger, JsonObject } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { ErrorLogMemoryRepository } from '#repositories/error-log/error-log.memory.repository'
import { LoggerMemoryRepository } from '#repositories/logger/logger.memory.repository'
import McpToolExecutorService from '#services/llm-chat/internal/mcp-tool-executor/mcp-tool-executor.service'
import LoggerService from '#services/logger/logger.service'
import type { McpSession } from '#services/mcp-transport/mcp-transport.contract'
import { provide } from '#tests/di-fixtures'
import { connectedSocket } from '#tests/socket-fixtures'

/**
 * The MCP audit log stored the whole `toolArgs`. The argument of a
 * tool is what the person typed in the chat rewrapped by the model, and the
 * `logs` collection has a read screen open to any ADMINISTRATOR.
 */
const SEGREDO = 'tr0ca-essa-senha-agora'

/** The container executor, writing through `LoggerService` into an in-memory history. */
function build(): {
  service: McpToolExecutorService
  logs: LoggerMemoryRepository
} {
  const logs = new LoggerMemoryRepository()
  const service = configureServiceTest({
    service: McpToolExecutorService,
    mocks: [
      provide(
        LoggerService,
        new LoggerService(logs, new ErrorLogMemoryRepository()),
      ),
    ],
  })

  return { service, logs }
}

/** The MCP session, with `callTool` answering `ok` without network. */
function mcpSession(): McpSession {
  return {
    tools: [],
    callTool: (): Promise<string> => Promise.resolve('ok'),
    close: (): Promise<void> => Promise.resolve(),
  }
}

async function run(toolArgs: JsonObject): Promise<Logger[]> {
  const { service, logs } = build()

  const { socket } = await connectedSocket()
  await service.execute({
    mcpSession: mcpSession(),
    toolName: 'rows_create',
    toolArgs,
    socket,
    userId: 'user-1',
  })

  // `logMcp` is fired with `void`: yields the turn once for it to finish.
  await new Promise((resolve) => setImmediate(resolve))

  return logs.pageMatching({
    criteria: { actions: null, objects: [], users: [], period: null },
    sort: {},
    skip: 0,
    limit: 100,
  })
}

describe('chat > MCP tool audit', () => {
  it('does not store the argument value', async () => {
    const recorded = await run({
      tableSlug: 'clientes',
      data: { observacao: SEGREDO },
    })

    const call = recorded.find((item) => item.url === 'mcp://rows_create')
    expect(JSON.stringify(call?.content)).not.toContain(SEGREDO)
  })

  it('writes the shape: the fields and the size', async () => {
    const recorded = await run({
      tableSlug: 'clientes',
      data: { observacao: SEGREDO },
    })

    const call = recorded.find((item) => item.url === 'mcp://rows_create')
    expect(call?.content).toEqual({
      arguments: ['data', 'tableSlug'],
      length: JSON.stringify({
        tableSlug: 'clientes',
        data: { observacao: SEGREDO },
      }).length,
    })
  })
})
