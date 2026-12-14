/**
 * In-app notification and the events the socket emits.
 *
 * A record type used by both sides (`architecture.md` §9).
 */

import type { Base, ValueOf } from './common.js'
import type { NOTIFICATION_TYPE } from '../enums/notification.js'
import type { Merge } from '../merge.js'

export type NotificationAction = {
  type: 'route' | 'url'
  href: string
  label?: string | null
} | null

export type NotificationSource = {
  pkg?: string | null
  tableSlug?: string | null
  rowId?: string | null
  anchorId?: string | null
} | null

export type Notification = Merge<
  Base,
  {
    userId: string
    type: ValueOf<typeof NOTIFICATION_TYPE>
    title: string
    body: string | null
    action: NotificationAction
    source: NotificationSource
    actorUserId: string | null
    read: boolean
    readAt: Date | null
  }
>
