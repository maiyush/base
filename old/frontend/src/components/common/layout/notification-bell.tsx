import {
  BellIcon,
  BellSlashIcon,
  CheckIcon,
  ChecksIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Link, getRouteApi } from '@tanstack/react-router'
import React from 'react'

import { Badge } from '#/components/ui/badge'
import { Button, buttonVariants } from '#/components/ui/button'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#/components/ui/empty'
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '#/components/ui/popover'
import { ScrollArea } from '#/components/ui/scroll-area'
import { Separator } from '#/components/ui/separator'
import { Spinner } from '#/components/ui/spinner'
import {
  invalidateNotificationsOnSuccess,
  useNotificationsSocket,
} from '#/hooks/use-notifications-socket'
import {
  useNotificationMarkAllAsReadMutation,
  useNotificationMarkAsReadMutation,
} from '#/integrations/tanstack-query/mutations/notification'
import {
  notificationUnreadCountQueryOptions,
  notificationsQueryOptions,
} from '#/integrations/tanstack-query/queries/notification'
import { profileQueryOptions } from '#/integrations/tanstack-query/queries/user'
import { cn } from '#/lib/cn'
import { formatRelativeTime } from '#/lib/i18n'
import { resolveNotificationDestination } from '#/lib/notification-target'
import { m } from '#/paraglide/messages.js'
import type { AccountNotificationShowResponse } from '@lowcodejs/shared'

const rootApi = getRouteApi('__root__')

/**
 * A notification with a destination is a real link: internal through the router, external only
 * with a safe scheme (`resolveNotificationDestination`). Without a destination (or with an
 * unsafe destination), a button. The bell and the notifications
 * screen use the same, each with its own class.
 */
export function NotificationTarget({
  notification,
  onClick,
  className,
  buttonClassName,
  children,
}: {
  readonly notification: AccountNotificationShowResponse
  readonly onClick: () => void
  readonly className: string
  /** Adds to `className` on the button: removes the button look from the block. */
  readonly buttonClassName: string
  readonly children: React.ReactNode
}): React.JSX.Element {
  const destination = resolveNotificationDestination(notification.action)

  if (destination?.type === 'url') {
    return (
      <a
        href={destination.href}
        className={className}
        onClick={onClick}
      >
        {children}
      </a>
    )
  }

  if (destination?.type === 'route') {
    return (
      <Link
        to={destination.path}
        search={destination.search}
        className={className}
        onClick={onClick}
      >
        {children}
      </Link>
    )
  }

  return (
    <Button
      type="button"
      variant="ghost"
      className={cn(className, buttonClassName)}
      onClick={onClick}
    >
      {children}
    </Button>
  )
}

/**
 * It speaks `Notification` and only `_private/layout.tsx` reaches it, and even so it
 * stays in `common/layout/`: the kit unit is the whole shell, and taking one
 * piece out of the ten would split the shell into two trees.
 */
export function NotificationBell(): React.JSX.Element {
  const { baseUrl } = rootApi.useLoaderData()
  const [open, setOpen] = React.useState(false)

  const profile = useQuery(profileQueryOptions())
  const isAuthenticated = profile.status === 'success'
  // On by default: old users do not have the field in the DB, so undefined is true too.
  let visualEnabled = false
  if (profile.status === 'success') {
    visualEnabled = profile.data.notificationsEnabled !== false
  }

  useNotificationsSocket({
    baseUrl,
    enabled: isAuthenticated,
    visualEnabled,
  })

  const unreadCount = useQuery({
    ...notificationUnreadCountQueryOptions(),
    enabled: isAuthenticated,
  })
  const list = useQuery(notificationsQueryOptions({ page: 1, perPage: 3 }))
  const markAsRead = useNotificationMarkAsReadMutation({
    onSuccess: invalidateNotificationsOnSuccess,
  })
  const markAllAsRead = useNotificationMarkAllAsReadMutation({
    onSuccess: invalidateNotificationsOnSuccess,
  })

  const total = unreadCount.data?.count ?? 0
  // The badge text, which the button name repeats.
  let unreadLabel = String(total)
  if (total > 99) unreadLabel = '99+'

  // The navigation belongs to the link itself (`NotificationTarget`): here it only marks it as
  // read and, when the click goes somewhere, closes the popover. Without a
  // destination (no action, or an unsafe URL) the popover stays open: closing
  // it led nowhere and hid that the item was marked read.
  function handleClick(notification: AccountNotificationShowResponse): void {
    if (!notification.read) {
      markAsRead.mutate({ _id: notification._id })
    }
    if (resolveNotificationDestination(notification.action)) setOpen(false)
  }

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
    >
      <PopoverTrigger
        render={
          <Button
            data-testid="notification-bell"
            variant="ghost"
            size="icon"
            className="relative cursor-pointer"
            // With unread ones the badge number goes into the name too
            // (WCAG 2.5.3): whoever drives by voice says what they see.
            aria-label={
              (total > 0 &&
                m.layout_notification_bell_notifications_unread({
                  count: unreadLabel,
                })) ||
              m.layout_notification_bell_notifications()
            }
          />
        }
      >
        <BellIcon />
        {total > 0 && (
          <Badge
            variant="destructive"
            className="absolute -top-1 -right-1 h-4 min-w-4 px-1 text-meta leading-none"
          >
            {unreadLabel}
          </Badge>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-80 p-0"
      >
        <PopoverHeader className="flex-row items-center justify-between px-3 py-2">
          <PopoverTitle className="text-sm font-semibold">
            {m.layout_notification_bell_notifications()}
          </PopoverTitle>
          <Button
            variant="ghost"
            size="sm"
            className="px-2 text-xs cursor-pointer"
            // Without an unread one there is nothing to mark: the click was a pointless PATCH.
            disabled={markAllAsRead.isPending || total === 0}
            onClick={() => markAllAsRead.mutate()}
          >
            {markAllAsRead.isPending && <Spinner data-icon="inline-start" />}
            {!markAllAsRead.isPending && (
              <ChecksIcon data-icon="inline-start" />
            )}
            {m.layout_notification_bell_mark_all()}
          </Button>
        </PopoverHeader>
        <Separator />
        <ScrollArea className="max-h-80">
          {list.isPending && (
            <div className="flex items-center justify-center py-8">
              <Spinner />
            </div>
          )}
          {list.isSuccess && list.data.data.length === 0 && (
            <Empty className="gap-2 px-3 py-8">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <BellSlashIcon />
                </EmptyMedia>
                <EmptyTitle>
                  {m.layout_notification_bell_no_notifications_here()}
                </EmptyTitle>
                <EmptyDescription className="text-xs">
                  {m.layout_notification_bell_mentions_invitations_system_notices_show()}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
          {list.isSuccess && list.data.data.length > 0 && (
            <ul className="divide-y">
              {list.data.data.map((notification) => (
                <li
                  key={notification._id}
                  data-unread={!notification.read || undefined}
                  className="group/notification flex items-start gap-1 px-2 py-1 hover:bg-accent transition-colors data-unread:bg-accent/40"
                >
                  <NotificationTarget
                    notification={notification}
                    onClick={() => handleClick(notification)}
                    className="flex-1 min-w-0 text-left px-1 py-1 cursor-pointer"
                    buttonClassName="h-auto flex-col items-stretch justify-start gap-0 rounded-none font-normal whitespace-normal hover:bg-transparent"
                  >
                    <div className="flex items-start gap-2">
                      {!notification.read && (
                        <span className="mt-1.5 size-2 rounded-full bg-primary shrink-0">
                          <span className="sr-only">
                            {m.layout_notification_bell_unread()}
                          </span>
                        </span>
                      )}
                      {notification.read && (
                        <span className="shrink-0">
                          <CheckIcon
                            aria-hidden
                            className="mt-0.5 size-3 text-muted-foreground"
                          />
                          <span className="sr-only">
                            {m.layout_notification_bell_read()}
                          </span>
                        </span>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm leading-tight font-normal text-muted-foreground group-data-unread/notification:font-medium group-data-unread/notification:text-foreground">
                          {notification.title}
                        </p>
                        {notification.body && (
                          <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                            {notification.body}
                          </p>
                        )}
                        <p className="text-meta text-muted-foreground mt-1">
                          {formatRelativeTime(notification.createdAt)}
                        </p>
                      </div>
                    </div>
                  </NotificationTarget>
                  {!notification.read && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="shrink-0 cursor-pointer"
                      aria-label={m.layout_notification_bell_mark_read()}
                      title={m.layout_notification_bell_mark_read()}
                      onClick={(e) => {
                        e.stopPropagation()
                        markAsRead.mutate({ _id: notification._id })
                      }}
                    >
                      <CheckIcon />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </ScrollArea>
        <Separator />
        <div className="px-3 py-2">
          <Link
            to="/notifications"
            className={buttonVariants({
              variant: 'ghost',
              size: 'sm',
              className: 'w-full h-8 text-xs cursor-pointer',
            })}
            onClick={() => setOpen(false)}
          >
            {m.layout_notification_bell_view_all()}
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  )
}
