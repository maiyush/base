import { isSafeHref } from '@lowcodejs/shared'
import type { NotificationAction } from '@lowcodejs/shared'

/** Where opening a notification goes: another site, or a screen of the app. */
export type NotificationDestination =
  | { readonly type: 'url'; readonly href: string }
  | {
      readonly type: 'route'
      readonly path: string
      readonly search: Readonly<Record<string, string>>
    }

/** An app path: one leading slash, not followed by a second one or a backslash. */
const APP_PATH = /^\/(?![/\\])/

/**
 * The destination of a notification action, or `null` when it has none or it
 * is not safe to follow.
 *
 * One decision for the three places that open a notification (the bell, the
 * notifications screen and the socket toast). They used to carry a copy each,
 * and the three guarded only the `url` branch: the `route` branch followed the
 * `href` as it came, and the router turns an absolute `https://` into a full
 * page navigation off the app. Today the server builds every `href` from a
 * table slug; the first one coming from a payload (an extension, a webhook)
 * would have opened the hole in three places at once.
 *
 * The route `href` carries a query string, and `to` takes only the path: the
 * search goes apart (_doc-lib/tanstack-router.md#guide/search-params).
 */
export function resolveNotificationDestination(
  action: NotificationAction | undefined,
): NotificationDestination | null {
  if (!action?.href || !isSafeHref(action.href)) return null

  if (action.type === 'url') return { type: 'url', href: action.href }

  if (!APP_PATH.test(action.href)) return null
  const target = new URL(action.href, 'http://route.local')
  return {
    type: 'route',
    path: target.pathname,
    search: Object.fromEntries(target.searchParams),
  }
}
