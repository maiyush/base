import { CHAT_EVENT } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { McpListedTool } from '#services/mcp-transport/mcp-transport.contract'
import { connectedSocket } from '#tests/socket-fixtures'

import McpToolApprovalService, {
  TOOL_PROPOSAL_TIMEOUT_MS,
} from './mcp-tool-approval.service'

/**
 * `docs/DECISIONS.md` #37: an assistant write only runs after the user
 * approves on screen. The classifier decides what is a write; the proposal waits for the
 * decision on the same socket, with a time cap.
 */
function tool(annotations?: McpListedTool['annotations']): McpListedTool {
  return {
    name: 'rows_create',
    description: 'Creates a row.',
    inputSchema: { type: 'object' },
    annotations,
  }
}

function service(): McpToolApprovalService {
  return configureServiceTest({ service: McpToolApprovalService })
}

/** The `id` of the emitted proposal, read from the payload without asserting the type. */
function proposalId(
  emitted: Array<{ event: string; payload: unknown }>,
): string | null {
  const proposal = emitted.find(
    (item) => item.event === CHAT_EVENT.TOOL_PROPOSAL,
  )
  const payload = proposal?.payload
  if (typeof payload !== 'object' || payload === null) return null
  if (!('id' in payload) || typeof payload.id !== 'string') return null
  return payload.id
}

afterEach(() => {
  vi.useRealTimers()
})

describe('McpToolApprovalService.isReadOnly', () => {
  it('reads only what declares readOnlyHint: true', () => {
    expect(service().isReadOnly(tool({ readOnlyHint: true }))).toBe(true)
  })

  it('treats a tool without the annotation as a write (fail-closed)', () => {
    expect(service().isReadOnly(tool())).toBe(false)
    expect(service().isReadOnly(tool({}))).toBe(false)
    expect(service().isReadOnly(tool({ readOnlyHint: false }))).toBe(false)
  })

  it('treats a tool missing from tools/list as a write', () => {
    expect(service().isReadOnly(undefined)).toBe(false)
  })
})

describe('McpToolApprovalService.propose', () => {
  it('emits the proposal with the tool and the arguments to review', async () => {
    const { socket, emitted, send } = await connectedSocket()

    const outcome = service().propose({
      socket,
      toolName: 'rows_create',
      toolArgs: { tableSlug: 'clientes', data: { nome: 'Ana' } },
      tool: tool({ readOnlyHint: false, title: 'Create row' }),
    })

    const id = proposalId(emitted())
    expect(emitted()).toContainEqual({
      event: CHAT_EVENT.TOOL_PROPOSAL,
      payload: {
        id,
        name: 'rows_create',
        title: 'Create row',
        description: 'Creates a row.',
        args: { tableSlug: 'clientes', data: { nome: 'Ana' } },
        destructive: true,
        expires_in_seconds: TOOL_PROPOSAL_TIMEOUT_MS / 1000,
      },
    })

    send(CHAT_EVENT.TOOL_DECISION, { id, decision: 'reject' })
    await expect(outcome).resolves.toBe('rejected')
  })

  it('resolves approved when the user approves the same proposal', async () => {
    const { socket, emitted, send } = await connectedSocket()

    const outcome = service().propose({
      socket,
      toolName: 'rows_create',
      toolArgs: {},
      tool: tool(),
    })

    const id = proposalId(emitted())
    send(CHAT_EVENT.TOOL_DECISION, { id, decision: 'approve' })

    await expect(outcome).resolves.toBe('approved')
    expect(emitted()).toContainEqual({
      event: CHAT_EVENT.TOOL_PROPOSAL_CLOSED,
      payload: { id, outcome: 'approved' },
    })
  })

  it('ignores a decision for another proposal and expires at the ceiling', async () => {
    const { socket, emitted, send } = await connectedSocket()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })

    let settled: string | null = null
    const outcome = service()
      .propose({ socket, toolName: 'rows_create', toolArgs: {}, tool: tool() })
      .then((value) => {
        settled = value
        return value
      })

    send(CHAT_EVENT.TOOL_DECISION, { id: 'forged', decision: 'approve' })
    send(CHAT_EVENT.TOOL_DECISION, { id: proposalId(emitted()) })

    // Packets arrive in order: when `sync` arrives, the two previous ones have already
    // gone through the listener. None closes the proposal.
    await new Promise((resolve) => {
      socket.once('sync', resolve)
      send('sync', null)
    })
    await new Promise((resolve) => setImmediate(resolve))
    expect(settled).toBeNull()
    expect(socket.listeners(CHAT_EVENT.TOOL_DECISION)).toHaveLength(1)

    vi.advanceTimersByTime(TOOL_PROPOSAL_TIMEOUT_MS)

    await expect(outcome).resolves.toBe('expired')
    expect(socket.listeners(CHAT_EVENT.TOOL_DECISION)).toHaveLength(0)
  })
})
