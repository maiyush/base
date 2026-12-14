import {
  BellSlashIcon,
  CheckIcon,
  ChecksIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import { useSuspenseQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import type React from 'react'
import { toast } from 'sonner'

import { NotificationTarget } from '#/components/common/layout'
import {
  PageHeader,
  PageHeaderTitle,
  PageShell,
  PageShellContent,
  PageShellHeader,
} from '#/components/common/page-shell'
import { LoadError } from '#/components/common/route-status'
import { DataTableEmpty } from '#/components/common/table'
import { Button } from '#/components/ui/button'
import { Item, ItemActions, ItemGroup, ItemMedia } from '#/components/ui/item'
import { Tabs, TabsList, TabsTrigger } from '#/components/ui/tabs'
import {
  invalidateNotifications,
  invalidateNotificationsOnSuccess,
} from '#/hooks/use-notifications-socket'
import {
  useNotificationDeleteMutation,
  useNotificationMarkAllAsReadMutation,
  useNotificationMarkAsReadMutation,
} from '#/integrations/tanstack-query/mutations/notification'
import { notificationsQueryOptions } from '#/integrations/tanstack-query/queries/notification'
import { detached } from '#/lib/detached'
import { handleApiError } from '#/lib/handle-api-error'
import { formatDate } from '#/lib/i18n'
import { m } from '#/paraglide/messages.js'
import type { AccountNotificationShowResponse } from '@lowcodejs/shared'

const route = getRouteApi('/_private/notifications/')

type Tab = 'all' | 'unread'

export function NotificationsView(): React.JSX.Element {
  const search = route.useSearch()
  const navigate = route.useNavigate()

  let tab: Tab = 'all'
  if (search.tab === 'unread') tab = 'unread'
  const page = search.page ?? 1

  // Switching tabs goes back to the first page.
  function selectTab(value: unknown): void {
    if (value === 'all') void navigate({ search: {} })
    if (value === 'unread') void navigate({ search: { tab: 'unread' } })
  }

  function goToPage(next: number): void {
    void navigate({ search: (prev) => ({ ...prev, page: next }) })
  }

  // The loader input (`loaderDeps`): the screen reads the cache it filled.
  const list = useSuspenseQuery(
    notificationsQueryOptions(route.useLoaderDeps()),
  )

  const markAsRead = useNotificationMarkAsReadMutation({
    onSuccess: invalidateNotificationsOnSuccess,
    onError(error) {
      handleApiError(error, { context: m.feedback_view_error_marking_read() })
    },
  })
  const markAllAsRead = useNotificationMarkAllAsReadMutation({
    async onSuccess(data, _variables, _onMutateResult, { client }) {
      await invalidateNotifications(client)
      toast.success(m.notifications_view_notifications_marked(), {
        description: m.notifications_view_notifications_were_marked_read({
          updated: data.updated,
        }),
      })
    },
    onError(error) {
      handleApiError(error, {
        context: m.feedback_view_error_marking_all_read(),
      })
    },
  })
  const deleteNotification = useNotificationDeleteMutation({
    onSuccess: invalidateNotificationsOnSuccess,
    onError(error) {
      handleApiError(error, {
        context: m.feedback_view_error_removing_notification(),
      })
    },
  })
  function handleOpen(notification: AccountNotificationShowResponse): void {
    if (!notification.read) {
      markAsRead.mutate({ _id: notification._id })
    }
  }

  return (
    <PageShell data-testid="notifications-page">
      <PageShellHeader>
        <PageHeader>
          <PageHeaderTitle>
            {m.notifications_view_notifications()}
          </PageHeaderTitle>
        </PageHeader>

        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => markAllAsRead.mutate()}
          disabled={markAllAsRead.isPending}
        >
          <ChecksIcon data-icon="inline-start" />
          {m.notifications_view_mark_all_read()}
        </Button>
      </PageShellHeader>

      <PageShellContent>
        <div className="flex flex-col gap-4 p-4">
          <Tabs
            value={tab}
            onValueChange={selectTab}
          >
            <TabsList>
              <TabsTrigger value="all">
                {m.notifications_view_all()}
              </TabsTrigger>
              <TabsTrigger value="unread">
                {m.notifications_view_unread_2()}
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {list.isError && (
            <LoadError
              message={list.error.message}
              refetch={detached(() => list.refetch())}
            />
          )}

          {list.isSuccess && list.data.data.length === 0 && (
            <DataTableEmpty
              icon={BellSlashIcon}
              title={m.notifications_view_no_notifications_here()}
              description={m.notifications_view_mentions_invitations_system_notices_show()}
            />
          )}

          {list.isSuccess && list.data.data.length > 0 && (
            <ItemGroup className="gap-2">
              {list.data.data.map((notification) => (
                <Item
                  key={notification._id}
                  role="listitem"
                  variant="outline"
                  data-unread={!notification.read || undefined}
                  className="group/notification items-start gap-3 px-4 py-3 hover:bg-accent data-unread:border-primary/30 data-unread:bg-accent/30"
                >
                  <ItemMedia className="mt-1 size-4">
                    {!notification.read && (
                      <span
                        role="img"
                        aria-label={m.notifications_view_unread()}
                        className="size-2 rounded-full bg-primary"
                      />
                    )}
                    {notification.read && (
                      <CheckIcon
                        aria-hidden={false}
                        role="img"
                        aria-label={m.notifications_view_read()}
                        className="size-4 text-muted-foreground"
                      />
                    )}
                  </ItemMedia>
                  <NotificationTarget
                    notification={notification}
                    onClick={() => handleOpen(notification)}
                    className="flex-1 text-left min-w-0 cursor-pointer"
                    buttonClassName="h-auto flex-col items-start justify-start gap-0 rounded-none p-0 font-normal whitespace-normal hover:bg-transparent"
                  >
                    <p className="text-sm font-normal text-muted-foreground group-data-unread/notification:font-medium group-data-unread/notification:text-foreground">
                      {notification.title}
                    </p>
                    {notification.body && (
                      <p className="text-xs text-muted-foreground mt-1 line-clamp-3">
                        {notification.body}
                      </p>
                    )}
                    <p className="text-meta text-muted-foreground mt-2">
                      {formatDate(notification.createdAt)}
                    </p>
                  </NotificationTarget>
                  <ItemActions className="flex-col gap-1">
                    {!notification.read && (
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        className="cursor-pointer"
                        title={m.notifications_view_mark_read()}
                        aria-label={m.notifications_view_mark_read()}
                        onClick={() =>
                          markAsRead.mutate({ _id: notification._id })
                        }
                      >
                        <ChecksIcon />
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      className="cursor-pointer"
                      title={m.common_remove()}
                      aria-label={m.notifications_view_remove_notification()}
                      onClick={() =>
                        deleteNotification.mutate({ _id: notification._id })
                      }
                    >
                      <TrashIcon />
                    </Button>
                  </ItemActions>
                </Item>
              ))}
            </ItemGroup>
          )}

          {list.isSuccess && list.data.meta.lastPage > 1 && (
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">
                {m.notifications_view_page({
                  page: list.data.meta.page,
                  lastPage: list.data.meta.lastPage,
                })}
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => goToPage(Math.max(1, page - 1))}
                >
                  {m.notifications_view_previous()}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={page >= list.data.meta.lastPage}
                  onClick={() =>
                    goToPage(Math.min(list.data.meta.lastPage, page + 1))
                  }
                >
                  {m.notifications_view_next()}
                </Button>
              </div>
            </div>
          )}
        </div>
      </PageShellContent>
    </PageShell>
  )
}
