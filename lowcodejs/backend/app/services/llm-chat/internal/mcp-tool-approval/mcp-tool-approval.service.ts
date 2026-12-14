import { randomUUID } from 'node:crypto'

import { CHAT_EVENT, CHAT_TOOL_DECISION } from '@lowcodejs/shared'
import type { ValueOf, JsonObject } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import type { Socket } from 'socket.io'

import { logger } from '#core/logger'
import { z } from '#core/validator'
import type { McpListedTool } from '#services/mcp-transport/mcp-transport.contract'

/**
 * The client `tool_decision` packet (`backend-fastify.md` §9): which proposal
 * and what the user decided. Outside the shape, the packet is ignored and the proposal
 * keeps waiting (or expires).
 */
export const ChatToolDecisionValidator = z.object({
  id: z.string().trim(),
  decision: z.enum(CHAT_TOOL_DECISION),
})

/** A write call the model asked for and the user needs to confirm. */
export type McpToolProposalRequest = {
  /** The conversation socket: only it receives the proposal and only its decision counts. */
  readonly socket: Socket
  readonly toolName: string
  readonly toolArgs: JsonObject
  /** The declaration in `tools/list`; absent when the model invented the name. */
  readonly tool: McpListedTool | undefined
}

/** How the proposal closed. Only `approved` lets the tool run. */
export type McpToolProposalOutcome = 'approved' | 'rejected' | 'expired'

/**
 * How long the proposal waits for the decision. Past the cap it expires and does not run:
 * the chat turn is not stuck on a forgotten open tab.
 */
export const TOOL_PROPOSAL_TIMEOUT_MS = 2 * 60 * 1000

/** The client decision, already validated, in the outcome the loop understands. */
const OUTCOME_BY_DECISION = {
  [CHAT_TOOL_DECISION.APPROVE]: 'approved',
  [CHAT_TOOL_DECISION.REJECT]: 'rejected',
} as const satisfies Record<
  ValueOf<typeof CHAT_TOOL_DECISION>,
  McpToolProposalOutcome
>

/**
 * The proposal lives on the conversation socket, not in a process map
 * (`domain.md` §11.2): the pending state is the closure of this call (the id,
 * the timer and the listeners), and it vanishes when it resolves.
 *
 * The decision is only read on the very socket that received the proposal, which is the
 * authenticated connection of a user on a plan (the
 * `ChatSocketService` handshake resolved both). That is why there is no room: another tab,
 * another user or another plan neither hears nor speaks through this socket.
 */
@Service()
export default class McpToolApprovalService {
  /**
   * Is the tool a read? Only when the MCP server declares
   * `annotations.readOnlyHint: true` (MCP spec, "Tool annotations"). Without an
   * annotation, or a tool outside `tools/list`, it is a write: the spec default
   * is `false`, and the error must fall on the side of asking for confirmation.
   */
  isReadOnly(tool: McpListedTool | undefined): boolean {
    return tool?.annotations?.readOnlyHint === true
  }

  /**
   * Emits the proposal through the conversation socket and waits for the user decision,
   * with a time cap. Expired or with the socket disconnected, it does not run.
   */
  async propose(
    request: McpToolProposalRequest,
  ): Promise<McpToolProposalOutcome> {
    const { socket, toolName, toolArgs, tool } = request
    const id = randomUUID()

    return new Promise<McpToolProposalOutcome>((resolve) => {
      let settled = false

      const settle = (outcome: McpToolProposalOutcome): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        socket.off(CHAT_EVENT.TOOL_DECISION, onDecision)
        socket.off('disconnect', onDisconnect)
        socket.emit(CHAT_EVENT.TOOL_PROPOSAL_CLOSED, { id, outcome })
        resolve(outcome)
      }

      // Socket.IO does not catch listener errors ("There is currently no
      // built-in error handling", https://socket.io/docs/v4/listening-to-events/):
      // the failure stays here, in the log, and the proposal goes on until it expires.
      const decide = (data: unknown): void => {
        try {
          const entry = ChatToolDecisionValidator.safeParse(data)
          // A packet outside the shape or of another proposal: ignored, as if it had not
          // arrived.
          if (!entry.success || entry.data.id !== id) return
          settle(OUTCOME_BY_DECISION[entry.data.decision])
        } catch (error) {
          logger.error({ err: error }, '[chat > tool-approval][error]')
        }
      }

      // The same listener goes into `on` and out in `off`: this is the reference.
      const onDecision = (data: unknown): void => {
        decide(data)
      }

      const onDisconnect = (): void => settle('rejected')

      const timer = setTimeout(
        () => settle('expired'),
        TOOL_PROPOSAL_TIMEOUT_MS,
      )

      socket.on(CHAT_EVENT.TOOL_DECISION, onDecision)
      socket.on('disconnect', onDisconnect)

      // `title` and `description` come from the MCP server the operator configured;
      // `args` is what the model asked for, and it is exactly what the user checks.
      socket.emit(CHAT_EVENT.TOOL_PROPOSAL, {
        id,
        name: toolName,
        title: tool?.annotations?.title ?? tool?.title ?? toolName,
        description: tool?.description ?? '',
        args: toolArgs,
        destructive: tool?.annotations?.destructiveHint !== false,
        expires_in_seconds: TOOL_PROPOSAL_TIMEOUT_MS / 1000,
      })
    })
  }
}
