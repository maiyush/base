/**
 * Socket.IO hook for the real-time notifications feed.
 *
 * Connects to the `/notifications` namespace authenticating via the JWT cookie. Each
 * event triggers invalidation of the notification queries and, optionally,
 * a toast (when the user has `notificationsEnabled` true and is not on the
 * `/notifications` page).
 */
import { useQueryClient } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import type { Socket } from 'socket.io-client'
import { toast } from 'sonner'

import { useSocketWorkspace } from '#/hooks/use-workspace-slug'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { NOTIFICATION_EVENT } from '#/lib/entity'
import { resolveNotificationDestination } from '#/lib/notification-target'
import { shapeGuard } from '#/lib/payload-guard'
import { openSocket, socketsClosed } from '#/lib/socket-registry'
import { m } from '#/paraglide/messages.js'
import type {
  AccountNotificationShowResponse,
  Merge,
  NotificationAction as NotificationActionRecord,
} from '@lowcodejs/shared'

/**
 * Invalidates the notifications without canceling the in-flight GET: the read/read
 * all mutation and the socket echo (READ/DELETED) arrive almost together, and
 * cancel-and-refetch was a doubled GET (NOTIF-01). Used by the socket, the bell and
 * the notifications screen.
 */
export function invalidateNotifications(client: QueryClient): Promise<void> {
  return invalidateResources(client, [['notifications']], {
    cancelRefetch: false,
  })
}

/** The `onSuccess` of the notification mutations that only need to invalidate. */
export function invalidateNotificationsOnSuccess(
  _data: unknown,
  _variables: unknown,
  _onMutateResult: unknown,
  { client }: { client: QueryClient },
): Promise<void> {
  return invalidateNotifications(client)
}

/**
 * What the toast reads from the created notification: title, body and the action. Body and
 * action are optional here: without them the toast shows only the title, instead of vanishing.
 */
type NotificationToast = Merge<
  Pick<AccountNotificationShowResponse, 'title'>,
  {
    body?: AccountNotificationShowResponse['body']
    action?: AccountNotificationShowResponse['action']
  }
>

// The socket payload arrives `unknown`: the action `href` goes to navigation, and
// only a notification with a checked shape becomes a toast.
const isNotificationToast = shapeGuard<NotificationToast>({
  title: 'string',
  body: 'string?',
  action: 'object?',
})

type NotificationAction = NonNullable<NotificationActionRecord>

const isNotificationAction = shapeGuard<NotificationAction>({
  type: 'string',
  href: 'string',
  label: 'string?',
})

export function useNotificationsSocket(args: {
  baseUrl: string
  enabled: boolean
  visualEnabled: boolean
}): void {
  const { workspaceId, ready: workspaceReady } = useSocketWorkspace()
  const { baseUrl, enabled, visualEnabled } = args
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const socketRef = useRef<Socket | null>(null)
  const visualEnabledRef = useRef(visualEnabled)
  const pathnameRef = useRef(pathname)

  useEffect(() => {
    visualEnabledRef.current = visualEnabled
  }, [visualEnabled])

  useEffect(() => {
    pathnameRef.current = pathname
  }, [pathname])

  useEffect(() => {
    if (!enabled) return
    if (!baseUrl) return
    if (!workspaceReady) return
    if (socketsClosed()) return

    const { socket, close } = openSocket(
      `${baseUrl}/notifications`,
      workspaceId,
    )
    socketRef.current = socket

    function onNotificationsChanged(): void {
      void invalidateNotifications(queryClient)
    }

    socket.on(NOTIFICATION_EVENT.CREATED, (payload: unknown): void => {
      onNotificationsChanged()

      const onNotificationsPage =
        pathnameRef.current.startsWith('/notifications')
      if (!visualEnabledRef.current) return
      if (onNotificationsPage) return
      if (!isNotificationToast(payload)) return
      const notification = payload

      let action: NotificationAction | null = null
      if (isNotificationAction(notification.action)) {
        action = notification.action
      }
      // The same guard as the bell and the notifications screen: the `href`
      // comes in the payload, built on the other side.
      const destination = resolveNotificationDestination(action)
      let toastAction: { label: string; onClick: () => void } | undefined
      if (action && destination) {
        toastAction = {
          label: action.label ?? m.notifications_toast_open(),
          onClick: (): void => {
            if (destination.type === 'url') {
              window.location.href = destination.href
              return
            }
            void navigate({ to: destination.path, search: destination.search })
          },
        }
      }

      toast(notification.title, {
        description: notification.body ?? undefined,
        closeButton: true,
        action: toastAction,
      })
    })

    socket.on(NOTIFICATION_EVENT.READ, onNotificationsChanged)
    socket.on(NOTIFICATION_EVENT.READ_ALL, onNotificationsChanged)

    return (): void => {
      close()
      socketRef.current = null
    }
    // `workspaceId` goes into the deps because it goes in the `io()` `auth`: without it
    // here, switching workspaces does not reconnect and the socket stays in the
    // previous workspace room.
  }, [baseUrl, enabled, queryClient, navigate, workspaceId, workspaceReady])
}
