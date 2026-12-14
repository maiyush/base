// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import * as React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { NOTIFICATION_EVENT } from '#/lib/entity'

import { useNotificationsSocket } from './use-notifications-socket'

type Handler = (payload?: unknown) => void

type OpenedSocket = {
  readonly url: string
  readonly workspaceId: string
  readonly handlers: Map<string, Handler>
  readonly close: ReturnType<typeof vi.fn>
}

type ToastOptions = {
  readonly action?: { readonly label: string; readonly onClick: () => void }
}

/** A Socket.IO stand-in: keeps the handlers so the test can emit. */
const sockets = vi.hoisted(() => {
  const opened: Array<OpenedSocket> = []
  return { opened, closed: false }
})
const navigate = vi.hoisted(() => vi.fn())
const toast = vi.hoisted(() =>
  vi.fn<(title: string, options: ToastOptions) => void>(),
)
const route = vi.hoisted(() => ({ pathname: '/tables' }))
const workspace = vi.hoisted(() => ({ workspaceId: 'w1', ready: true }))

vi.mock('#/lib/socket-registry', () => ({
  socketsClosed: (): boolean => sockets.closed,
  openSocket: (url: string, workspaceId: string): object => {
    const handlers = new Map<string, Handler>()
    const close = vi.fn()
    sockets.opened.push({ url, workspaceId, handlers, close })
    return {
      socket: {
        on: (event: string, handler: Handler): void => {
          handlers.set(event, handler)
        },
      },
      close,
    }
  },
}))
vi.mock('#/hooks/use-workspace-slug', () => ({
  useSocketWorkspace: (): typeof workspace => workspace,
}))
vi.mock('@tanstack/react-router', () => ({
  useNavigate: (): typeof navigate => navigate,
  useRouterState: ({
    select,
  }: {
    select: (state: { location: { pathname: string } }) => string
  }): string => select({ location: { pathname: route.pathname } }),
}))
vi.mock('sonner', () => ({ toast }))

const client = new QueryClient()

function wrapper({
  children,
}: {
  readonly children: React.ReactNode
}): React.JSX.Element {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

function connect(
  overrides: Partial<{ enabled: boolean; visualEnabled: boolean }> = {},
): ReturnType<typeof renderHook<void, unknown>> {
  return renderHook(
    () =>
      useNotificationsSocket({
        baseUrl: 'http://api.test',
        enabled: true,
        visualEnabled: true,
        ...overrides,
      }),
    { wrapper },
  )
}

function emit(event: string, payload?: unknown): void {
  const handler = sockets.opened.at(-1)?.handlers.get(event)
  if (!handler) throw new Error(`no handler for ${event}`)
  handler(payload)
}

/**
 * The real-time notifications feed: each event invalidates the notification
 * queries and, when it fits, toasts (`frontend.md` §11.1: the typecheck does not
 * see a dropped call).
 */
describe('useNotificationsSocket', () => {
  const invalidate = vi.spyOn(client, 'invalidateQueries')

  beforeEach(() => {
    vi.clearAllMocks()
    sockets.opened.length = 0
    sockets.closed = false
    route.pathname = '/tables'
    workspace.workspaceId = 'w1'
    workspace.ready = true
  })

  it('connects to the notifications namespace of the current workspace', () => {
    connect()

    expect(sockets.opened).toHaveLength(1)
    expect(sockets.opened[0]).toMatchObject({
      url: 'http://api.test/notifications',
      workspaceId: 'w1',
    })
  })

  it('does not connect when disabled, before the workspace or after logout', () => {
    connect({ enabled: false })
    workspace.ready = false
    connect()
    workspace.ready = true
    sockets.closed = true
    connect()

    expect(sockets.opened).toHaveLength(0)
  })

  it('a created notification invalidates the feed and toasts', () => {
    connect()

    emit(NOTIFICATION_EVENT.CREATED, { title: 'Novo pedido', body: 'Mesa 3' })

    expect(invalidate).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ['notifications'] }),
      expect.objectContaining({ cancelRefetch: false }),
    )
    expect(toast).toHaveBeenCalledWith('Novo pedido', {
      description: 'Mesa 3',
      closeButton: true,
      action: undefined,
    })
  })

  it('the toast action opens the screen of the notification', () => {
    connect()
    emit(NOTIFICATION_EVENT.CREATED, {
      title: 'Novo pedido',
      action: { type: 'route', href: '/tables/pedidos?row=r1', label: 'Abrir' },
    })

    const action = toast.mock.calls[0]?.[1].action
    expect(action).toMatchObject({ label: 'Abrir' })
    action?.onClick()

    expect(navigate).toHaveBeenCalledWith({
      to: '/tables/pedidos',
      search: { row: 'r1' },
    })
  })

  it('no toast with the visual alert off, on the notifications page or for a malformed payload', () => {
    connect({ visualEnabled: false })
    emit(NOTIFICATION_EVENT.CREATED, { title: 'A' })
    route.pathname = '/notifications'
    connect()
    emit(NOTIFICATION_EVENT.CREATED, { title: 'B' })
    route.pathname = '/tables'
    connect()
    emit(NOTIFICATION_EVENT.CREATED, { title: 42 })

    expect(toast).not.toHaveBeenCalled()
    expect(invalidate).toHaveBeenCalledTimes(3)
  })

  it('read and read-all only invalidate the feed', () => {
    connect()

    emit(NOTIFICATION_EVENT.READ)
    emit(NOTIFICATION_EVENT.READ_ALL)

    expect(invalidate).toHaveBeenCalledTimes(2)
    expect(toast).not.toHaveBeenCalled()
  })

  it('closes the socket on unmount and reconnects on a workspace switch', () => {
    const { rerender, unmount } = connect()
    const first = sockets.opened[0]

    workspace.workspaceId = 'w2'
    rerender()
    expect(first?.close).toHaveBeenCalledOnce()
    expect(sockets.opened.at(-1)?.workspaceId).toBe('w2')

    unmount()
    expect(sockets.opened.at(-1)?.close).toHaveBeenCalledOnce()
  })
})
