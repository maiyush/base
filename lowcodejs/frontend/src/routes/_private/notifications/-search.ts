import { choice, page } from '#/lib/list-search'

// Optional on the way out: a link to the screen needs no `search`.
export type NotificationsSearch = {
  tab?: 'unread'
  page?: number
}

/** Tab and page in the URL: browser back and F5 bring back the same list. */
export const validateNotificationsSearch = (
  search: Record<string, unknown>,
): NotificationsSearch => ({
  tab: choice(search.tab, ['unread'] as const),
  page: page(search.page),
})

/** Page size of the notification list. */
export const NOTIFICATIONS_PER_PAGE = 20

/**
 * The list request: the loader and the screen build it from this one place,
 * so both hit the same cache key.
 */
export function notificationListParams(search: NotificationsSearch): {
  page: number
  perPage: number
  unreadOnly: boolean
} {
  return {
    page: search.page ?? 1,
    perPage: NOTIFICATIONS_PER_PAGE,
    unreadOnly: search.tab === 'unread',
  }
}
