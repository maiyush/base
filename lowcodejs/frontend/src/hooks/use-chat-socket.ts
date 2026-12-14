/**
 * Socket.IO hook for the AI chat.
 * Follows the protocol of `backend/app/services/chat/chat-socket/chat-socket.service.ts`.
 * Invalidates TanStack Query queries after tool results that modify data.
 */
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { Socket } from 'socket.io-client'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { useSocketWorkspace } from '#/hooks/use-workspace-slug'
import { HTTPErrorCode, renewSession } from '#/integrations/tanstack-query/http'
import { chatHistoryKey, toStoredMessages } from '#/lib/chat-history'
import type { FileData } from '#/lib/chat-history'
import type { CHAT_TOOL_DECISION } from '#/lib/entity'
import { CHAT_EVENT, CHAT_TOOL_PREFIX } from '#/lib/entity'
import {
  readStoredJson,
  removeStored,
  writeStoredJson,
} from '#/lib/local-store'
import { isListOf, shapeGuard } from '#/lib/payload-guard'
import { openSocket, socketsClosed } from '#/lib/socket-registry'
import { m } from '#/paraglide/messages.js'
import type { JsonObject, Merge, ValueOf } from '@lowcodejs/shared'

export type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  file?: FileData
  /** Always present: the screen decides the notice by it, never by the text. */
  variant: 'default' | 'system-warning'
}

/** How the history arrives from `localStorage`: an old version saved without `variant`. */
type StoredChatMessage = Merge<
  ChatMessage,
  { variant?: ChatMessage['variant'] }
>

export type ToolActivity = {
  id: string
  type: 'tool_call' | 'tool_result' | 'tool_error'
  name: string
  args?: JsonObject
  preview?: string
  errorMessage?: string
}

/**
 * A write the assistant wants to make that only runs if the user approves
 * (`docs/DECISIONS.md` #37). `deciding` marks the answer already sent, waiting
 * for `tool_proposal_closed`.
 */
export type ToolProposal = {
  id: string
  name: string
  title: string
  description: string
  args: JsonObject
  destructive: boolean
  expiresInSeconds: number
  deciding: boolean
}

export type ToolDecision = ValueOf<typeof CHAT_TOOL_DECISION>

export type ChatStatus = 'connecting' | 'ready' | 'thinking' | 'idle' | 'error'

// Read-only tools (they do not modify data)
const READ_ONLY_TOOLS = new Set([
  'auth_check',
  'tables_list',
  'tables_find',
  'fields_list',
  'fields_find',
  'rows_list',
  'rows_find',
  'files_list',
  'profile_get',
])

type LlmInfo = {
  llm_provider?: string
  llm_provider_label?: string
  llm_model?: string
}

/*
 * The server events, each with its own guard: the socket payload arrives
 * `unknown` and is only read after being checked (`typescript.md` §2). An event out
 * of shape is ignored, like an event that never arrived.
 */

const LLM_INFO_SHAPE = {
  llm_provider: 'string?',
  llm_provider_label: 'string?',
  llm_model: 'string?',
} as const

const isLlmInfo = shapeGuard<LlmInfo>(LLM_INFO_SHAPE)

const isStatusEvent = shapeGuard<{ message: string }>({ message: 'string' })

const isReadyEvent = shapeGuard<
  Merge<LlmInfo, { message: string; tools_count: number }>
>({ ...LLM_INFO_SHAPE, message: 'string', tools_count: 'number' })

const isToolCallEvent = shapeGuard<{ name: string; args: JsonObject }>({
  name: 'string',
  args: 'object',
})

const isToolResultEvent = shapeGuard<{ name: string; preview: string }>({
  name: 'string',
  preview: 'string',
})

const isToolErrorEvent = shapeGuard<{ name: string; message: string }>({
  name: 'string',
  message: 'string',
})

const isToolProposalEvent = shapeGuard<{
  id: string
  name: string
  title: string
  description: string
  args: JsonObject
  destructive: boolean
  expires_in_seconds: number
}>({
  id: 'string',
  name: 'string',
  title: 'string',
  description: 'string',
  args: 'object',
  destructive: 'boolean',
  expires_in_seconds: 'number',
})

const isToolProposalClosedEvent = shapeGuard<{ id: string; outcome: string }>({
  id: 'string',
  outcome: 'string',
})

/** The variant is free text on the wire; only `system-warning` changes the bubble. */
const isMessageEvent = shapeGuard<{ content: string; variant?: string }>({
  content: 'string',
  variant: 'string?',
})

const isErrorEvent = shapeGuard<{ message: string; code?: string }>({
  message: 'string',
  code: 'string?',
})

/** Closes the tool's last `tool_call` call with the result or the error. */
function settleToolCall(
  activities: Array<ToolActivity>,
  name: string,
  outcome: Pick<ToolActivity, 'type' | 'preview' | 'errorMessage'>,
): Array<ToolActivity> {
  const updated = [...activities]
  for (let i = updated.length - 1; i >= 0; i--) {
    const activity = updated[i]
    if (!activity) continue
    if (activity.name === name && activity.type === 'tool_call') {
      updated[i] = { ...activity, ...outcome }
      break
    }
  }
  return updated
}

// Tool prefix -> keys its result makes stale.
const INVALIDATION_BY_TOOL_PREFIX: Array<
  [string, Array<ReadonlyArray<unknown>>]
> = [
  [CHAT_TOOL_PREFIX.TABLES, [queryKeys.tables.all, queryKeys.menus.all]],
  [CHAT_TOOL_PREFIX.FIELDS, [queryKeys.tables.all]],
  [CHAT_TOOL_PREFIX.ROWS, [queryKeys.tables.all]],
  [CHAT_TOOL_PREFIX.FILES, [queryKeys.tables.all]],
  [CHAT_TOOL_PREFIX.PROFILE, [queryKeys.profile.all]],
]

/**
 * The saved history has the message shape: `localStorage` is outside data
 * (another app version saved it, or someone messed with devtools). What the
 * screen reads from each one is enough; the attachment goes as it came.
 */
function isChatMessageList(value: unknown): value is Array<StoredChatMessage> {
  return isListOf(
    value,
    (message): message is StoredChatMessage =>
      isStoredMessageShape(message) &&
      (message.role === 'user' || message.role === 'assistant') &&
      (message.variant === undefined ||
        message.variant === 'default' ||
        message.variant === 'system-warning'),
  )
}

/** The fields the screen reads from a stored message, checked by type. */
const isStoredMessageShape = shapeGuard<{
  id: string
  content: string
  role: string
  variant?: string
}>({ id: 'string', content: 'string', role: 'string', variant: 'string?' })

let messageIdCounter = 0
function nextId(): string {
  messageIdCounter += 1
  return `msg-${messageIdCounter}-${Date.now()}`
}

export function useChatSocket(
  baseUrl: string,
  persistHistory = false,
): {
  messages: Array<ChatMessage>
  toolActivities: Array<ToolActivity>
  proposals: Array<ToolProposal>
  decideProposal: (id: string, decision: ToolDecision) => void
  status: ChatStatus
  statusMessage: string
  toolsCount: number
  llmProviderLabel: string | null
  llmModel: string | null
  sendMessage: (text: string, file?: FileData) => void
  clearMessages: () => void
  reconnect: () => void
  isConnected: boolean
} {
  // Subscribed, not read from `getState()`: switching workspaces must reconnect
  // the socket on the new plane, otherwise the conversation keeps talking to the previous one. And
  // the history key is per workspace.
  const { workspaceId, ready: workspaceReady } = useSocketWorkspace()
  const storageKey = chatHistoryKey(workspaceId)

  // `sendMessage` and `clearMessages` are stable (`useCallback` without deps) and the
  // socket lives in an effect: both read the configuration from here, not from the
  // first render's closure; turning the history on in the settings did not
  // reach them.
  const persistRef = useRef({ persistHistory, storageKey })
  useEffect(() => {
    persistRef.current = { persistHistory, storageKey }
  }, [persistHistory, storageKey])

  // No `= persistRef.current` default: compiler 1.0 does not compile a default
  // parameter read from a ref (BuildHIR, MemberExpression); the caller passes it.
  function loadMessages(persist: {
    persistHistory: boolean
    storageKey: string
  }): Array<ChatMessage> {
    if (!persist.persistHistory) return []
    const stored = readStoredJson(persist.storageKey, [], isChatMessageList)
    return stored.map((message): ChatMessage => ({
      ...message,
      variant: message.variant ?? 'default',
    }))
  }

  const saveMessages = (msgs: Array<ChatMessage>): void => {
    if (!persistRef.current.persistHistory) return
    writeStoredJson(persistRef.current.storageKey, toStoredMessages(msgs))
  }

  const queryClient = useQueryClient()
  // The first render reads the props, not the ref the effects keep current.
  const [messages, setMessages] = useState<Array<ChatMessage>>(() =>
    loadMessages({ persistHistory, storageKey }),
  )

  /** Appends the message and saves the history. */
  const appendMessage = (message: ChatMessage): void => {
    setMessages((prev) => {
      const next = [...prev, message]
      saveMessages(next)
      return next
    })
  }

  const [toolActivities, setToolActivities] = useState<Array<ToolActivity>>([])
  const [proposals, setProposals] = useState<Array<ToolProposal>>([])
  const [status, setStatus] = useState<ChatStatus>('connecting')
  const [statusMessage, setStatusMessage] = useState<string>(
    m.chat_status_connecting(),
  )
  const [toolsCount, setToolsCount] = useState(0)
  const [llmProviderLabel, setLlmProviderLabel] = useState<string | null>(null)
  const [llmModel, setLlmModel] = useState<string | null>(null)
  const [isConnected, setIsConnected] = useState(false)
  const socketRef = useRef<Socket | null>(null)

  /**
   * Invalidates the relevant queries after a tool_result that modifies data.
   * Maps the tool name prefix to the affected query keys.
   */
  const invalidateQueriesForTool = (toolName: string): void => {
    if (READ_ONLY_TOOLS.has(toolName)) return

    for (const [prefix, keys] of INVALIDATION_BY_TOOL_PREFIX) {
      if (!toolName.startsWith(prefix)) continue
      for (const queryKey of keys) {
        void queryClient.invalidateQueries({ queryKey })
      }
    }
  }

  // The socket handlers read the current render through an effect event: the socket only
  // reconnects when the address or the workspace change
  // (react.dev/reference/react/useEffectEvent).
  const onSocketMessage = useEffectEvent((message: ChatMessage): void =>
    appendMessage(message),
  )
  const onToolResult = useEffectEvent((toolName: string): void =>
    invalidateQueriesForTool(toolName),
  )

  useEffect(() => {
    if (!workspaceReady) return (): void => undefined
    if (socketsClosed()) return (): void => undefined

    // The active plane goes into the handshake, as in the other sockets. The server
    // resolves the workspace Setting on it (AI key, assistant toggle)
    // and the MANAGE_CHAT capability; without the field all of that fell on the installation,
    // even though the backend itself documents that it is per workspace.
    const { socket, close } = openSocket(baseUrl, workspaceId)

    socketRef.current = socket

    // The server sent an explicit error (configuration or authentication).
    let serverError = false

    // The handshake sends the access cookie as is, and the server can only
    // refuse it: expired (15 min) or already discarded by the browser. HTTP renews
    // by itself on 401; here it is the socket's turn. Once per attempt: if the
    // renewal does not lead to a ready connection (READY clears the mark), the session
    // really ended and the error is fatal.
    let sessionRenewed = false

    // Unmounting or switching workspaces during the renewal discards this
    // socket; the `connect()` after the `await` turned it back on, and it stayed alive
    // outside any effect, talking on the old plane.
    let disposed = false

    /** The assistant answer (or the error notice) ends the round. */
    function finishWithAssistantMessage(
      content: string,
      variant: ChatMessage['variant'],
    ): void {
      onSocketMessage({ id: nextId(), role: 'assistant', content, variant })
      setToolActivities([])
      setStatus('idle')
    }

    function applyLlmInfo(data: LlmInfo): void {
      setLlmProviderLabel(data.llm_provider_label ?? data.llm_provider ?? null)
      setLlmModel(data.llm_model ?? null)
    }

    socket.on('connect', () => {
      serverError = false
      setIsConnected(true)
      setStatus('connecting')
    })

    // The two codes the server uses to refuse the access cookie in the handshake:
    // missing (the browser already discarded it) and expired/invalid.
    const SESSION_CHAT_CODES = new Set<string>([
      HTTPErrorCode.AUTHENTICATION_REQUIRED,
      HTTPErrorCode.INVALID_REFRESH_TOKEN,
    ])

    async function renewAndReconnect(): Promise<boolean> {
      sessionRenewed = true
      setStatus('connecting')
      setStatusMessage(m.chat_status_renewing())
      try {
        await renewSession()
      } catch {
        return false
      }
      if (disposed) return true
      // The server disconnects right after the error, and Socket.IO does not reconnect
      // by itself when the disconnection comes from it. If the renewal won the race
      // against `disconnect`, wait for it: a `connect()` on a socket still connected does
      // nothing, and a disconnection that came later would go unanswered.
      if (socket.connected) {
        await new Promise<void>((resolve) => {
          socket.once('disconnect', () => resolve())
        })
      }
      if (disposed) return true
      socket.connect()
      return true
    }

    socket.on('disconnect', () => {
      setIsConnected(false)
      // The server rejects the pending proposal when the connection drops: the card
      // no longer has anyone to answer to.
      setProposals([])
      // Does not overwrite status and message when the server already sent the error.
      if (!serverError) {
        setStatus('connecting')
        setStatusMessage(m.chat_status_reconnecting())
      }
    })

    // --- Eventos do protocolo do agent ---

    socket.on(CHAT_EVENT.STATUS, (data: unknown) => {
      if (!isStatusEvent(data)) return
      setStatusMessage(data.message)
    })

    socket.on(CHAT_EVENT.READY, (data: unknown) => {
      if (!isReadyEvent(data)) return
      setStatusMessage(data.message)
      setToolsCount(data.tools_count)
      applyLlmInfo(data)
      setStatus('idle')
      // Connection ready with the current cookie: a next expiration on the same
      // socket (the server rejects the message when the handshake token
      // expires) can renew again, instead of becoming a fatal error.
      sessionRenewed = false

      // Sends the history back so the backend has the conversation context.
      if (persistRef.current.persistHistory) {
        const stored = loadMessages(persistRef.current)
        if (stored.length > 0) {
          socket.emit(CHAT_EVENT.HISTORY, {
            messages: stored.map((message) => ({
              role: message.role,
              content: message.content,
            })),
          })
        }
      }
    })

    socket.on(CHAT_EVENT.THINKING, () => {
      setStatus('thinking')
      setToolActivities([])
    })

    socket.on(CHAT_EVENT.LLM_INFO, (data: unknown) => {
      if (!isLlmInfo(data)) return
      applyLlmInfo(data)
    })

    socket.on(CHAT_EVENT.TOOL_CALL, (data: unknown) => {
      if (!isToolCallEvent(data)) return
      setToolActivities((prev) => [
        ...prev,
        {
          id: nextId(),
          type: 'tool_call',
          name: data.name,
          args: data.args,
        },
      ])
    })

    socket.on(CHAT_EVENT.TOOL_RESULT, (data: unknown) => {
      if (!isToolResultEvent(data)) return
      setToolActivities((prev) =>
        settleToolCall(prev, data.name, {
          type: 'tool_result',
          preview: data.preview,
        }),
      )

      // Invalidate queries after a tool that modifies data
      onToolResult(data.name)
    })

    socket.on(CHAT_EVENT.TOOL_ERROR, (data: unknown) => {
      if (!isToolErrorEvent(data)) return
      setToolActivities((prev) =>
        settleToolCall(prev, data.name, {
          type: 'tool_error',
          errorMessage: data.message,
        }),
      )
    })

    socket.on(CHAT_EVENT.TOOL_PROPOSAL, (data: unknown) => {
      if (!isToolProposalEvent(data)) return
      setProposals((prev) => [
        ...prev.filter((proposal) => proposal.id !== data.id),
        {
          id: data.id,
          name: data.name,
          title: data.title,
          description: data.description,
          args: data.args,
          destructive: data.destructive,
          expiresInSeconds: data.expires_in_seconds,
          deciding: false,
        },
      ])
    })

    // Approved, rejected or expired: the card leaves. Expiring is the server's
    // decision, not a local clock's.
    socket.on(CHAT_EVENT.TOOL_PROPOSAL_CLOSED, (data: unknown) => {
      if (!isToolProposalClosedEvent(data)) return
      setProposals((prev) => prev.filter((proposal) => proposal.id !== data.id))
    })

    socket.on(CHAT_EVENT.MESSAGE, (data: unknown) => {
      if (!isMessageEvent(data)) return
      let variant: ChatMessage['variant'] = 'default'
      if (data.variant === 'system-warning') variant = 'system-warning'
      finishWithAssistantMessage(data.content, variant)
    })

    // By `code`, never by message substring (`typescript.md` §5): the
    // next backend text revision would rewire the reconnection against a
    // fatal error.
    const FATAL_CHAT_CODES = new Set<string>([
      HTTPErrorCode.AUTHENTICATION_REQUIRED,
      HTTPErrorCode.INVALID_REFRESH_TOKEN,
      'INSUFFICIENT_PERMISSIONS',
      'AI_NOT_CONFIGURED',
    ])

    function failFatal(message: string): void {
      serverError = true
      socket.io.opts.reconnection = false
      setStatus('error')
      setStatusMessage(message)
    }

    socket.on(CHAT_EVENT.ERROR, (data: unknown) => {
      if (!isErrorEvent(data)) return
      const fatal = Boolean(data.code && FATAL_CHAT_CODES.has(data.code))
      const session = Boolean(data.code && SESSION_CHAT_CODES.has(data.code))

      if (session && !sessionRenewed) {
        serverError = true
        void (async (): Promise<void> => {
          const renewed = await renewAndReconnect()
          if (!renewed) failFatal(data.message)
        })()
        return
      }

      if (fatal) {
        failFatal(data.message)
        return
      }

      finishWithAssistantMessage(data.message, 'system-warning')
    })

    return (): void => {
      disposed = true
      close()
      socketRef.current = null
    }
  }, [baseUrl, workspaceId, workspaceReady])

  const sendMessage = (text: string, file?: FileData): void => {
    if (!socketRef.current) return

    appendMessage({
      id: nextId(),
      role: 'user',
      content: text,
      file,
      variant: 'default',
    })

    socketRef.current.emit(CHAT_EVENT.MESSAGE, {
      message: text,
      file,
    })
  }

  const decideProposal = (id: string, decision: ToolDecision): void => {
    const socket = socketRef.current
    if (!socket) return
    setProposals((prev) =>
      prev.map((proposal) => {
        if (proposal.id !== id) return proposal
        return { ...proposal, deciding: true }
      }),
    )
    socket.emit(CHAT_EVENT.TOOL_DECISION, { id, decision })
  }

  const clearMessages = (): void => {
    setMessages([])
    setToolActivities([])
    setStatus('idle')
    if (persistRef.current.persistHistory) {
      removeStored(persistRef.current.storageKey)
    }
  }

  const reconnect = (): void => {
    const socket = socketRef.current
    if (!socket) return
    socket.io.opts.reconnection = true
    setStatus('connecting')
    setStatusMessage(m.chat_status_connecting())
    socket.connect()
  }

  return {
    messages,
    toolActivities,
    proposals,
    decideProposal,
    status,
    statusMessage,
    toolsCount,
    llmProviderLabel,
    llmModel,
    sendMessage,
    clearMessages,
    reconnect,
    isConnected,
  }
}
