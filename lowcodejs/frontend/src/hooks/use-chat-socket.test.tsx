// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import * as React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { chatHistoryKey } from '#/lib/chat-history'
import { CHAT_EVENT } from '#/lib/entity'
import { m } from '#/paraglide/messages.js'

import { useChatSocket } from './use-chat-socket'

type Handler = (payload?: unknown) => void

type OpenedSocket = {
  readonly url: string
  readonly workspaceId: string
  readonly handlers: Map<string, Handler>
  readonly onceHandlers: Map<string, Handler>
  readonly emit: ReturnType<typeof vi.fn>
  readonly connect: ReturnType<typeof vi.fn>
  readonly close: ReturnType<typeof vi.fn>
  readonly io: { readonly opts: { reconnection: boolean } }
  readonly state: { connected: boolean }
}

/** A Socket.IO stand-in: keeps the handlers so the test can emit. */
const sockets = vi.hoisted(() => {
  const opened: Array<OpenedSocket> = []
  return { opened, closed: false }
})
const workspace = vi.hoisted(() => ({ workspaceId: 'w1', ready: true }))
const renewSession = vi.hoisted(() => vi.fn<() => Promise<void>>())

vi.mock('#/lib/socket-registry', () => ({
  socketsClosed: (): boolean => sockets.closed,
  openSocket: (url: string, workspaceId: string): object => {
    const handlers = new Map<string, Handler>()
    const onceHandlers = new Map<string, Handler>()
    const close = vi.fn()
    const emitSpy = vi.fn()
    const connectSpy = vi.fn()
    const io = { opts: { reconnection: true } }
    const state = { connected: false }
    sockets.opened.push({
      url,
      workspaceId,
      handlers,
      onceHandlers,
      emit: emitSpy,
      connect: connectSpy,
      close,
      io,
      state,
    })
    return {
      socket: {
        on: (event: string, handler: Handler): void => {
          handlers.set(event, handler)
        },
        once: (event: string, handler: Handler): void => {
          onceHandlers.set(event, handler)
        },
        emit: emitSpy,
        connect: connectSpy,
        io,
        get connected(): boolean {
          return state.connected
        },
      },
      close,
    }
  },
}))
vi.mock('#/hooks/use-workspace-slug', () => ({
  useSocketWorkspace: (): typeof workspace => workspace,
}))
vi.mock('#/integrations/tanstack-query/http', () => ({
  HTTPErrorCode: {
    AUTHENTICATION_REQUIRED: 'AUTHENTICATION_REQUIRED',
    INVALID_REFRESH_TOKEN: 'INVALID_REFRESH_TOKEN',
  },
  renewSession,
}))

const client = new QueryClient()

function wrapper({
  children,
}: {
  readonly children: React.ReactNode
}): React.JSX.Element {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

function connect(
  persistHistory = false,
): ReturnType<
  typeof renderHook<ReturnType<typeof useChatSocket>, { persist: boolean }>
> {
  return renderHook(
    ({ persist }) => useChatSocket('http://api.test', persist),
    {
      wrapper,
      initialProps: { persist: persistHistory },
    },
  )
}

function current(): OpenedSocket {
  const socket = sockets.opened.at(-1)
  if (!socket) throw new Error('no socket opened')
  return socket
}

function emit(event: string, payload?: unknown): void {
  const handler = current().handlers.get(event)
  if (!handler) throw new Error(`no handler for ${event}`)
  act(() => {
    handler(payload)
  })
}

async function emitAsync(event: string, payload?: unknown): Promise<void> {
  const handler = current().handlers.get(event)
  if (!handler) throw new Error(`no handler for ${event}`)
  await act(async () => {
    handler(payload)
    await Promise.resolve()
  })
}

const READY = {
  message: 'Ready',
  tools_count: 7,
  llm_provider: 'openai',
  llm_provider_label: 'OpenAI',
  llm_model: 'gpt-x',
}

const PROPOSAL = {
  id: 'p1',
  name: 'rows_delete',
  title: 'Delete rows',
  description: 'Deletes 3 rows',
  args: { count: 3 },
  destructive: true,
  expires_in_seconds: 60,
}

function readHistory(workspaceId = 'w1'): unknown {
  const raw = localStorage.getItem(chatHistoryKey(workspaceId))
  if (raw === null) return null
  const parsed: unknown = JSON.parse(raw)
  return parsed
}

/**
 * Characterization of the AI chat hook: pins what it does today, odd parts
 * included, so a refactor cannot change it silently (TASKS 20.36).
 */
describe('useChatSocket', () => {
  const invalidate = vi.spyOn(client, 'invalidateQueries')

  beforeEach(() => {
    vi.clearAllMocks()
    sockets.opened.length = 0
    sockets.closed = false
    workspace.workspaceId = 'w1'
    workspace.ready = true
    localStorage.clear()
    renewSession.mockResolvedValue(undefined)
  })

  describe('connection', () => {
    it('opens the socket on the base URL and workspace with the initial state', () => {
      const { result } = connect()

      expect(sockets.opened).toHaveLength(1)
      expect(current()).toMatchObject({
        url: 'http://api.test',
        workspaceId: 'w1',
      })
      expect(result.current).toMatchObject({
        messages: [],
        toolActivities: [],
        proposals: [],
        status: 'connecting',
        statusMessage: m.chat_status_connecting(),
        toolsCount: 0,
        llmProviderLabel: null,
        llmModel: null,
        isConnected: false,
      })
    })

    it('does not connect before the workspace is ready or after logout', () => {
      workspace.ready = false
      connect()
      workspace.ready = true
      sockets.closed = true
      connect()

      expect(sockets.opened).toHaveLength(0)
    })

    it('listens to exactly the protocol events', () => {
      connect()

      expect([...current().handlers.keys()].sort()).toEqual(
        [
          'connect',
          'disconnect',
          CHAT_EVENT.STATUS,
          CHAT_EVENT.READY,
          CHAT_EVENT.THINKING,
          CHAT_EVENT.LLM_INFO,
          CHAT_EVENT.TOOL_CALL,
          CHAT_EVENT.TOOL_RESULT,
          CHAT_EVENT.TOOL_ERROR,
          CHAT_EVENT.TOOL_PROPOSAL,
          CHAT_EVENT.TOOL_PROPOSAL_CLOSED,
          CHAT_EVENT.MESSAGE,
          CHAT_EVENT.ERROR,
        ].sort(),
      )
    })

    it('closes the socket on unmount and reconnects on a workspace switch', () => {
      const { rerender, unmount } = connect()
      const first = current()

      workspace.workspaceId = 'w2'
      rerender({ persist: false })
      expect(first.close).toHaveBeenCalledOnce()
      expect(current().workspaceId).toBe('w2')

      unmount()
      expect(current().close).toHaveBeenCalledOnce()
    })

    it('connect marks connected and keeps the status connecting', () => {
      const { result } = connect()

      emit('connect')

      expect(result.current.isConnected).toBe(true)
      expect(result.current.status).toBe('connecting')
    })

    it('disconnect drops the proposals and shows the reconnecting notice', () => {
      const { result } = connect()
      emit('connect')
      emit(CHAT_EVENT.TOOL_PROPOSAL, PROPOSAL)

      emit('disconnect')

      expect(result.current.isConnected).toBe(false)
      expect(result.current.proposals).toEqual([])
      expect(result.current.status).toBe('connecting')
      expect(result.current.statusMessage).toBe(m.chat_status_reconnecting())
    })

    it('disconnect after a fatal server error keeps the error status', () => {
      const { result } = connect()
      emit(CHAT_EVENT.ERROR, {
        message: 'No AI key',
        code: 'AI_NOT_CONFIGURED',
      })

      emit('disconnect')

      expect(result.current.status).toBe('error')
      expect(result.current.statusMessage).toBe('No AI key')
    })

    it('a new connect clears the fatal error mark', () => {
      const { result } = connect()
      emit(CHAT_EVENT.ERROR, {
        message: 'No AI key',
        code: 'AI_NOT_CONFIGURED',
      })
      emit('connect')

      emit('disconnect')

      expect(result.current.status).toBe('connecting')
      expect(result.current.statusMessage).toBe(m.chat_status_reconnecting())
    })
  })

  describe('status, ready, thinking and llm_info', () => {
    it('status updates only the message; a malformed payload is ignored', () => {
      const { result } = connect()

      emit(CHAT_EVENT.STATUS, { message: 'Loading tools' })
      emit(CHAT_EVENT.STATUS, { message: 42 })

      expect(result.current.statusMessage).toBe('Loading tools')
      expect(result.current.status).toBe('connecting')
    })

    it('ready sets message, tools count, llm info and goes idle', () => {
      const { result } = connect()

      emit(CHAT_EVENT.READY, READY)

      expect(result.current).toMatchObject({
        status: 'idle',
        statusMessage: 'Ready',
        toolsCount: 7,
        llmProviderLabel: 'OpenAI',
        llmModel: 'gpt-x',
      })
    })

    it('ready falls back to the provider id when there is no label', () => {
      const { result } = connect()

      emit(CHAT_EVENT.READY, {
        message: 'Ready',
        tools_count: 1,
        llm_provider: 'openai',
      })

      expect(result.current.llmProviderLabel).toBe('openai')
      expect(result.current.llmModel).toBeNull()
    })

    it('a malformed ready is ignored entirely', () => {
      const { result } = connect()

      emit(CHAT_EVENT.READY, { message: 'Ready', tools_count: '7' })

      expect(result.current.status).toBe('connecting')
      expect(result.current.toolsCount).toBe(0)
    })

    it('thinking sets the thinking status and clears the tool activities', () => {
      const { result } = connect()
      emit(CHAT_EVENT.TOOL_CALL, { name: 'rows_list', args: {} })

      emit(CHAT_EVENT.THINKING)

      expect(result.current.status).toBe('thinking')
      expect(result.current.toolActivities).toEqual([])
    })

    it('llm_info updates provider and model; a malformed payload is ignored', () => {
      const { result } = connect()

      emit(CHAT_EVENT.LLM_INFO, {
        llm_provider: 'anthropic',
        llm_model: 'claude-x',
      })
      expect(result.current.llmProviderLabel).toBe('anthropic')
      expect(result.current.llmModel).toBe('claude-x')

      emit(CHAT_EVENT.LLM_INFO, { llm_model: 5 })
      expect(result.current.llmModel).toBe('claude-x')
    })

    it('llm_info without fields resets provider and model to null', () => {
      const { result } = connect()
      emit(CHAT_EVENT.READY, READY)

      emit(CHAT_EVENT.LLM_INFO, {})

      expect(result.current.llmProviderLabel).toBeNull()
      expect(result.current.llmModel).toBeNull()
    })
  })

  describe('tools', () => {
    it('tool_call appends an activity; malformed payload is ignored', () => {
      const { result } = connect()

      emit(CHAT_EVENT.TOOL_CALL, { name: 'rows_list', args: { a: 1 } })
      emit(CHAT_EVENT.TOOL_CALL, { name: 'rows_list' })

      expect(result.current.toolActivities).toMatchObject([
        {
          type: 'tool_call',
          name: 'rows_list',
          args: { a: 1 },
        },
      ])
    })

    it('tool_result settles the last open call of that tool', () => {
      const { result } = connect()
      emit(CHAT_EVENT.TOOL_CALL, { name: 'rows_list', args: {} })
      emit(CHAT_EVENT.TOOL_CALL, { name: 'rows_list', args: { n: 2 } })

      emit(CHAT_EVENT.TOOL_RESULT, { name: 'rows_list', preview: '3 rows' })

      expect(result.current.toolActivities.map((a) => a.type)).toEqual([
        'tool_call',
        'tool_result',
      ])
      expect(result.current.toolActivities[1]).toMatchObject({
        preview: '3 rows',
        args: { n: 2 },
      })
    })

    it('tool_result with no matching call changes nothing', () => {
      const { result } = connect()
      emit(CHAT_EVENT.TOOL_CALL, { name: 'rows_list', args: {} })

      emit(CHAT_EVENT.TOOL_RESULT, { name: 'other', preview: 'x' })

      expect(result.current.toolActivities).toHaveLength(1)
      expect(result.current.toolActivities[0]?.type).toBe('tool_call')
    })

    it('tool_error settles the call with the error message', () => {
      const { result } = connect()
      emit(CHAT_EVENT.TOOL_CALL, { name: 'rows_create', args: {} })

      emit(CHAT_EVENT.TOOL_ERROR, { name: 'rows_create', message: 'Denied' })

      expect(result.current.toolActivities[0]).toMatchObject({
        type: 'tool_error',
        errorMessage: 'Denied',
      })
      expect(invalidate).not.toHaveBeenCalled()
    })

    it('a read-only tool result does not invalidate any query', () => {
      connect()

      emit(CHAT_EVENT.TOOL_RESULT, { name: 'rows_list', preview: 'x' })
      emit(CHAT_EVENT.TOOL_RESULT, { name: 'profile_get', preview: 'x' })

      expect(invalidate).not.toHaveBeenCalled()
    })

    it('a tables_ write invalidates tables and menus', () => {
      connect()

      emit(CHAT_EVENT.TOOL_RESULT, { name: 'tables_create', preview: 'x' })

      expect(invalidate).toHaveBeenCalledTimes(2)
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: queryKeys.tables.all,
      })
      expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.menus.all })
    })

    it('fields_, rows_ and files_ writes invalidate tables only', () => {
      connect()

      emit(CHAT_EVENT.TOOL_RESULT, { name: 'fields_create', preview: 'x' })
      emit(CHAT_EVENT.TOOL_RESULT, { name: 'rows_delete', preview: 'x' })
      emit(CHAT_EVENT.TOOL_RESULT, { name: 'files_remove', preview: 'x' })

      expect(invalidate).toHaveBeenCalledTimes(3)
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: queryKeys.tables.all,
      })
      expect(invalidate).not.toHaveBeenCalledWith({
        queryKey: queryKeys.menus.all,
      })
    })

    it('a profile_ write invalidates the profile', () => {
      connect()

      emit(CHAT_EVENT.TOOL_RESULT, { name: 'profile_update', preview: 'x' })

      expect(invalidate).toHaveBeenCalledOnce()
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: queryKeys.profile.all,
      })
    })

    it('an unknown tool prefix invalidates nothing', () => {
      connect()

      emit(CHAT_EVENT.TOOL_RESULT, { name: 'weather_get', preview: 'x' })

      expect(invalidate).not.toHaveBeenCalled()
    })
  })

  describe('proposals', () => {
    it('tool_proposal adds a card mapped to camelCase, not deciding', () => {
      const { result } = connect()

      emit(CHAT_EVENT.TOOL_PROPOSAL, PROPOSAL)

      expect(result.current.proposals).toEqual([
        {
          id: 'p1',
          name: 'rows_delete',
          title: 'Delete rows',
          description: 'Deletes 3 rows',
          args: { count: 3 },
          destructive: true,
          expiresInSeconds: 60,
          deciding: false,
        },
      ])
    })

    it('a repeated proposal id replaces the old card and moves it to the end', () => {
      const { result } = connect()
      emit(CHAT_EVENT.TOOL_PROPOSAL, PROPOSAL)
      emit(CHAT_EVENT.TOOL_PROPOSAL, { ...PROPOSAL, id: 'p2' })

      emit(CHAT_EVENT.TOOL_PROPOSAL, { ...PROPOSAL, title: 'Again' })

      expect(result.current.proposals.map((p) => p.id)).toEqual(['p2', 'p1'])
      expect(result.current.proposals[1]?.title).toBe('Again')
    })

    it('a malformed proposal is ignored', () => {
      const { result } = connect()

      emit(CHAT_EVENT.TOOL_PROPOSAL, { ...PROPOSAL, destructive: 'yes' })

      expect(result.current.proposals).toEqual([])
    })

    it('tool_proposal_closed removes only that card', () => {
      const { result } = connect()
      emit(CHAT_EVENT.TOOL_PROPOSAL, PROPOSAL)
      emit(CHAT_EVENT.TOOL_PROPOSAL, { ...PROPOSAL, id: 'p2' })

      emit(CHAT_EVENT.TOOL_PROPOSAL_CLOSED, { id: 'p1', outcome: 'approved' })
      emit(CHAT_EVENT.TOOL_PROPOSAL_CLOSED, { id: 'p2' })

      expect(result.current.proposals.map((p) => p.id)).toEqual(['p2'])
    })

    it('decideProposal marks the card deciding and emits the decision', () => {
      const { result } = connect()
      emit(CHAT_EVENT.TOOL_PROPOSAL, PROPOSAL)
      emit(CHAT_EVENT.TOOL_PROPOSAL, { ...PROPOSAL, id: 'p2' })

      act(() => {
        result.current.decideProposal('p1', 'approve')
      })

      expect(result.current.proposals.map((p) => p.deciding)).toEqual([
        true,
        false,
      ])
      expect(current().emit).toHaveBeenCalledWith(CHAT_EVENT.TOOL_DECISION, {
        id: 'p1',
        decision: 'approve',
      })
    })

    it('decideProposal for an unknown id still emits and changes no card', () => {
      const { result } = connect()
      emit(CHAT_EVENT.TOOL_PROPOSAL, PROPOSAL)

      act(() => {
        result.current.decideProposal('nope', 'reject')
      })

      expect(result.current.proposals[0]?.deciding).toBe(false)
      expect(current().emit).toHaveBeenCalledWith(CHAT_EVENT.TOOL_DECISION, {
        id: 'nope',
        decision: 'reject',
      })
    })

    it('decideProposal does nothing without a socket', () => {
      workspace.ready = false
      const { result } = connect()

      act(() => {
        result.current.decideProposal('p1', 'approve')
      })

      expect(sockets.opened).toHaveLength(0)
    })
  })

  describe('message and error events', () => {
    it('message appends an assistant bubble, clears activities and goes idle', () => {
      const { result } = connect()
      emit(CHAT_EVENT.THINKING)
      emit(CHAT_EVENT.TOOL_CALL, { name: 'rows_list', args: {} })

      emit(CHAT_EVENT.MESSAGE, { content: 'Hello' })

      expect(result.current.messages).toMatchObject([
        {
          role: 'assistant',
          content: 'Hello',
          variant: 'default',
        },
      ])
      expect(result.current.toolActivities).toEqual([])
      expect(result.current.status).toBe('idle')
    })

    it('only the system-warning variant is kept; any other text becomes default', () => {
      const { result } = connect()

      emit(CHAT_EVENT.MESSAGE, { content: 'a', variant: 'system-warning' })
      emit(CHAT_EVENT.MESSAGE, { content: 'b', variant: 'whatever' })
      emit(CHAT_EVENT.MESSAGE, { content: 5 })

      expect(result.current.messages.map((x) => x.variant)).toEqual([
        'system-warning',
        'default',
      ])
    })

    it('a non-fatal error becomes a system-warning assistant message', () => {
      const { result } = connect()

      emit(CHAT_EVENT.ERROR, { message: 'Rate limited' })

      expect(result.current.messages).toMatchObject([
        {
          role: 'assistant',
          content: 'Rate limited',
          variant: 'system-warning',
        },
      ])
      expect(result.current.status).toBe('idle')
    })

    it('a fatal code stops reconnection and sets the error status', () => {
      const { result } = connect()

      emit(CHAT_EVENT.ERROR, {
        message: 'Forbidden',
        code: 'INSUFFICIENT_PERMISSIONS',
      })

      expect(current().io.opts.reconnection).toBe(false)
      expect(result.current.status).toBe('error')
      expect(result.current.statusMessage).toBe('Forbidden')
      expect(result.current.messages).toEqual([])
    })

    it('a malformed error is ignored', () => {
      const { result } = connect()

      emit(CHAT_EVENT.ERROR, { code: 'AI_NOT_CONFIGURED' })

      expect(result.current.status).toBe('connecting')
    })
  })

  describe('session renewal on auth errors', () => {
    it('renews the session and reconnects the socket', async () => {
      const { result } = connect()

      await emitAsync(CHAT_EVENT.ERROR, {
        message: 'Expired',
        code: 'AUTHENTICATION_REQUIRED',
      })

      expect(renewSession).toHaveBeenCalledOnce()
      expect(current().connect).toHaveBeenCalledOnce()
      expect(result.current.status).toBe('connecting')
      expect(result.current.statusMessage).toBe(m.chat_status_renewing())
      expect(current().io.opts.reconnection).toBe(true)
    })

    it('a second auth error before ready is fatal, with no new renewal', async () => {
      const { result } = connect()
      await emitAsync(CHAT_EVENT.ERROR, {
        message: 'Expired',
        code: 'INVALID_REFRESH_TOKEN',
      })

      await emitAsync(CHAT_EVENT.ERROR, {
        message: 'Really expired',
        code: 'INVALID_REFRESH_TOKEN',
      })

      expect(renewSession).toHaveBeenCalledOnce()
      expect(result.current.status).toBe('error')
      expect(result.current.statusMessage).toBe('Really expired')
      expect(current().io.opts.reconnection).toBe(false)
    })

    it('ready after a renewal allows renewing again', async () => {
      connect()
      await emitAsync(CHAT_EVENT.ERROR, {
        message: 'Expired',
        code: 'AUTHENTICATION_REQUIRED',
      })
      emit(CHAT_EVENT.READY, READY)

      await emitAsync(CHAT_EVENT.ERROR, {
        message: 'Expired',
        code: 'AUTHENTICATION_REQUIRED',
      })

      expect(renewSession).toHaveBeenCalledTimes(2)
    })

    it('a failed renewal is a fatal error with the server message', async () => {
      renewSession.mockRejectedValue(new Error('refresh failed'))
      const { result } = connect()

      await emitAsync(CHAT_EVENT.ERROR, {
        message: 'Expired',
        code: 'AUTHENTICATION_REQUIRED',
      })

      expect(current().connect).not.toHaveBeenCalled()
      expect(result.current.status).toBe('error')
      expect(result.current.statusMessage).toBe('Expired')
    })

    it('waits for the disconnect when the socket is still connected', async () => {
      connect()
      current().state.connected = true

      await emitAsync(CHAT_EVENT.ERROR, {
        message: 'Expired',
        code: 'AUTHENTICATION_REQUIRED',
      })
      expect(current().connect).not.toHaveBeenCalled()

      const onDisconnect = current().onceHandlers.get('disconnect')
      await act(async () => {
        onDisconnect?.()
        await Promise.resolve()
      })

      expect(current().connect).toHaveBeenCalledOnce()
    })

    it('does not reconnect a socket disposed during the renewal', async () => {
      let finishRenewal: () => void = () => undefined
      renewSession.mockReturnValue(
        new Promise<void>((resolve) => {
          finishRenewal = resolve
        }),
      )
      const { unmount } = connect()
      await emitAsync(CHAT_EVENT.ERROR, {
        message: 'Expired',
        code: 'AUTHENTICATION_REQUIRED',
      })
      const socket = current()

      unmount()
      await act(async () => {
        finishRenewal()
        await Promise.resolve()
      })

      expect(socket.connect).not.toHaveBeenCalled()
    })
  })

  describe('sendMessage', () => {
    it('appends the user message and emits it with the file', () => {
      const { result } = connect()
      const file = { type: 'pdf', filename: 'a.pdf' } as const

      act(() => {
        result.current.sendMessage('Hi', file)
      })

      expect(result.current.messages).toMatchObject([
        {
          role: 'user',
          content: 'Hi',
          file,
          variant: 'default',
        },
      ])
      expect(current().emit).toHaveBeenCalledWith(CHAT_EVENT.MESSAGE, {
        message: 'Hi',
        file,
      })
    })

    it('emits file undefined when there is no attachment', () => {
      const { result } = connect()

      act(() => {
        result.current.sendMessage('Hi')
      })

      expect(current().emit).toHaveBeenCalledWith(CHAT_EVENT.MESSAGE, {
        message: 'Hi',
        file: undefined,
      })
    })

    it('does nothing without a socket (not even the local message)', () => {
      workspace.ready = false
      const { result } = connect()

      act(() => {
        result.current.sendMessage('Hi')
      })

      expect(result.current.messages).toEqual([])
    })
  })

  describe('history in localStorage', () => {
    it('stores nothing when persistence is off', () => {
      const { result } = connect(false)

      act(() => {
        result.current.sendMessage('Hi')
      })
      emit(CHAT_EVENT.MESSAGE, { content: 'Hello' })

      expect(localStorage.length).toBe(0)
    })

    it('saves every appended message under the per-workspace key', () => {
      const { result } = connect(true)

      act(() => {
        result.current.sendMessage('Hi')
      })
      emit(CHAT_EVENT.MESSAGE, { content: 'Hello' })

      expect(chatHistoryKey('w1')).toBe('lowcodejs:chat-history:v1:w1')
      expect(readHistory()).toEqual([
        expect.objectContaining({ role: 'user', content: 'Hi' }),
        expect.objectContaining({ role: 'assistant', content: 'Hello' }),
      ])
      expect(readHistory('w2')).toBeNull()
    })

    it('stores the attachment without data_uri and extracted_text', () => {
      const { result } = connect(true)

      act(() => {
        result.current.sendMessage('Look', {
          type: 'image',
          filename: 'a.png',
          content_type: 'image/png',
          data_uri: 'data:image/png;base64,AAAA',
          extracted_text: 'text',
        })
      })

      expect(readHistory()).toEqual([
        expect.objectContaining({
          file: {
            type: 'image',
            filename: 'a.png',
            content_type: 'image/png',
          },
        }),
      ])
    })

    it('keeps only the last 100 messages', () => {
      const { result } = connect(true)

      act(() => {
        for (let i = 0; i < 101; i++) result.current.sendMessage(`m${i}`)
      })

      const stored = readHistory()
      expect(Array.isArray(stored)).toBe(true)
      expect(stored).toHaveLength(100)
      expect(stored).toEqual(
        expect.arrayContaining([expect.objectContaining({ content: 'm100' })]),
      )
      expect(stored).not.toEqual(
        expect.arrayContaining([expect.objectContaining({ content: 'm0' })]),
      )
    })

    it('loads the saved history on the first render, defaulting a missing variant', () => {
      localStorage.setItem(
        chatHistoryKey('w1'),
        JSON.stringify([
          { id: 'a', role: 'user', content: 'old' },
          {
            id: 'b',
            role: 'assistant',
            content: 'warn',
            variant: 'system-warning',
          },
        ]),
      )

      const { result } = connect(true)

      expect(result.current.messages).toMatchObject([
        { id: 'a', role: 'user', content: 'old', variant: 'default' },
        {
          id: 'b',
          role: 'assistant',
          content: 'warn',
          variant: 'system-warning',
        },
      ])
    })

    it('does not load the saved history when persistence is off', () => {
      localStorage.setItem(
        chatHistoryKey('w1'),
        JSON.stringify([{ id: 'a', role: 'user', content: 'old' }]),
      )

      const { result } = connect(false)

      expect(result.current.messages).toEqual([])
    })

    it('ignores an invalid stored history (bad JSON, bad role, bad variant)', () => {
      const key = chatHistoryKey('w1')
      localStorage.setItem(key, '{broken')
      expect(connect(true).result.current.messages).toEqual([])

      localStorage.setItem(
        key,
        JSON.stringify([{ id: 'a', role: 'system', content: 'x' }]),
      )
      expect(connect(true).result.current.messages).toEqual([])

      localStorage.setItem(
        key,
        JSON.stringify([
          { id: 'a', role: 'user', content: 'x', variant: 'loud' },
        ]),
      )
      expect(connect(true).result.current.messages).toEqual([])
    })

    it('ready sends the stored history (role and content only) as context', () => {
      localStorage.setItem(
        chatHistoryKey('w1'),
        JSON.stringify([
          { id: 'a', role: 'user', content: 'q', variant: 'default' },
          { id: 'b', role: 'assistant', content: 'r', variant: 'default' },
        ]),
      )
      connect(true)

      emit(CHAT_EVENT.READY, READY)

      expect(current().emit).toHaveBeenCalledWith(CHAT_EVENT.HISTORY, {
        messages: [
          { role: 'user', content: 'q' },
          { role: 'assistant', content: 'r' },
        ],
      })
    })

    it('ready sends no history when empty or when persistence is off', () => {
      connect(true)
      emit(CHAT_EVENT.READY, READY)
      expect(current().emit).not.toHaveBeenCalled()

      localStorage.setItem(
        chatHistoryKey('w1'),
        JSON.stringify([{ id: 'a', role: 'user', content: 'q' }]),
      )
      connect(false)
      emit(CHAT_EVENT.READY, READY)
      expect(current().emit).not.toHaveBeenCalled()
    })

    it('turning persistence on after mount makes the next message save', () => {
      const { result, rerender } = connect(false)

      rerender({ persist: true })
      act(() => {
        result.current.sendMessage('Hi')
      })

      expect(readHistory()).toEqual([
        expect.objectContaining({ content: 'Hi' }),
      ])
    })

    it('the history key follows the workspace', () => {
      const { result, rerender } = connect(true)

      workspace.workspaceId = 'w2'
      rerender({ persist: true })
      act(() => {
        result.current.sendMessage('Hi')
      })

      expect(readHistory('w1')).toBeNull()
      expect(readHistory('w2')).toEqual([
        expect.objectContaining({ content: 'Hi' }),
      ])
    })
  })

  describe('clearMessages', () => {
    it('empties messages and activities, goes idle and removes the stored history', () => {
      const { result } = connect(true)
      act(() => {
        result.current.sendMessage('Hi')
      })
      emit(CHAT_EVENT.TOOL_CALL, { name: 'rows_list', args: {} })

      act(() => {
        result.current.clearMessages()
      })

      expect(result.current.messages).toEqual([])
      expect(result.current.toolActivities).toEqual([])
      expect(result.current.status).toBe('idle')
      expect(readHistory()).toBeNull()
    })

    it('leaves the proposals and the status message alone', () => {
      const { result } = connect(false)
      emit(CHAT_EVENT.STATUS, { message: 'Working' })
      emit(CHAT_EVENT.TOOL_PROPOSAL, PROPOSAL)

      act(() => {
        result.current.clearMessages()
      })

      expect(result.current.proposals).toHaveLength(1)
      expect(result.current.statusMessage).toBe('Working')
    })

    it('does not touch storage when persistence is off', () => {
      localStorage.setItem(chatHistoryKey('w1'), '[]')
      const { result } = connect(false)

      act(() => {
        result.current.clearMessages()
      })

      expect(localStorage.getItem(chatHistoryKey('w1'))).toBe('[]')
    })
  })

  describe('reconnect', () => {
    it('re-enables reconnection, shows connecting and connects the socket', () => {
      const { result } = connect()
      emit(CHAT_EVENT.ERROR, {
        message: 'Forbidden',
        code: 'AI_NOT_CONFIGURED',
      })
      expect(current().io.opts.reconnection).toBe(false)

      act(() => {
        result.current.reconnect()
      })

      expect(current().io.opts.reconnection).toBe(true)
      expect(current().connect).toHaveBeenCalledOnce()
      expect(result.current.status).toBe('connecting')
      expect(result.current.statusMessage).toBe(m.chat_status_connecting())
    })

    it('does nothing without a socket', () => {
      workspace.ready = false
      const { result } = connect()

      act(() => {
        result.current.reconnect()
      })

      expect(result.current.status).toBe('connecting')
      expect(sockets.opened).toHaveLength(0)
    })

    it('does nothing after unmount clears the socket', () => {
      const { result, unmount } = connect()
      const socket = current()
      unmount()

      result.current.reconnect()

      expect(socket.connect).not.toHaveBeenCalled()
    })
  })
})
