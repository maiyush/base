export const NOTIFICATION_EVENT = {
  CREATED: 'notification:created',
  READ: 'notification:read',
  READ_ALL: 'notification:read_all',
} as const

export type NotificationEvent =
  (typeof NOTIFICATION_EVENT)[keyof typeof NOTIFICATION_EVENT]

export const NOTIFICATION_EVENTS: ReadonlyArray<NotificationEvent> =
  Object.values(NOTIFICATION_EVENT)

export const NOTIFICATION_TYPE = {
  FORUM_MENTION: 'FORUM_MENTION',
  KANBAN_COMMENT_MENTION: 'KANBAN_COMMENT_MENTION',
  ROW_MEMBER_ASSIGNED: 'ROW_MEMBER_ASSIGNED',
  GENERIC: 'GENERIC',
} as const

export type NotificationType =
  (typeof NOTIFICATION_TYPE)[keyof typeof NOTIFICATION_TYPE]

export const NOTIFICATION_TYPES: ReadonlyArray<NotificationType> =
  Object.values(NOTIFICATION_TYPE)
