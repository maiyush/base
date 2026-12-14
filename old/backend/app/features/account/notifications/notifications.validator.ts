import type {
  Merge,
  AccountNotificationMarkAsReadValidator,
  AccountNotificationPaginateValidator,
} from '@lowcodejs/shared'

import type { WithActor, z } from '#core/validator'

/** Owner scope, injected by the controller from the session. */
export type AccountNotificationPaginatePayload = Readonly<
  Merge<z.infer<typeof AccountNotificationPaginateValidator>, WithActor>
>

/**
 * Owner scope of the other operations. The `actor` comes from the authentication
 * middleware, passed on by the controller, and never from the body.
 */
export type AccountNotificationUnreadCountPayload = WithActor

export type AccountNotificationMarkAllAsReadPayload = WithActor

export type AccountNotificationMarkAsReadPayload = Readonly<
  Merge<z.infer<typeof AccountNotificationMarkAsReadValidator>, WithActor>
>

export type AccountNotificationDeletePayload =
  AccountNotificationMarkAsReadPayload
