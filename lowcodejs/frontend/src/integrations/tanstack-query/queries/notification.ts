import { keepPreviousData, queryOptions } from '@tanstack/react-query'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { search } from '#/lib/list-search'
import type {
  AccountNotificationShowResponse,
  Paginated,
} from '@lowcodejs/shared'

import { request } from '../http'
import type { ReadOptions } from './_shared'

// ---------------------------------------------------------------------------
// Params and response shapes that only these factories use
// ---------------------------------------------------------------------------

type NotificationListParams = {
  page?: number
  perPage?: number
  unreadOnly?: boolean
}

export type NotificationUnreadCount = { count: number }

// ---------------------------------------------------------------------------
// /notifications
// ---------------------------------------------------------------------------

export const notificationsQueryOptions = (
  params: NotificationListParams = {},
): ReadOptions<
  Paginated<AccountNotificationShowResponse>,
  ReturnType<typeof queryKeys.notifications.paginated>
> => {
  // Defaults resolved once: the key and the request are the same object.
  const resolved = {
    page: params.page ?? 1,
    perPage: params.perPage ?? 20,
    unreadOnly: params.unreadOnly ?? false,
  }
  return queryOptions({
    queryKey: queryKeys.notifications.paginated(resolved),
    queryFn: async ({ signal }) =>
      request<Paginated<AccountNotificationShowResponse>>(
        '/notifications/paginated'.concat(search(resolved)),
        { signal },
      ),
    placeholderData: keepPreviousData,
  })
}

export const notificationUnreadCountQueryOptions = (): ReadOptions<
  NotificationUnreadCount,
  ReturnType<typeof queryKeys.notifications.unreadCount>
> =>
  queryOptions({
    queryKey: queryKeys.notifications.unreadCount(),
    queryFn: async ({ signal }) =>
      request<NotificationUnreadCount>('/notifications/unread-count', {
        signal,
      }),
  })
