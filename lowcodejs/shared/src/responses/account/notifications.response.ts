import { NOTIFICATION_TYPE } from '../../enums/notification.js'
import type {
  NotificationAction,
  NotificationSource,
} from '../../records/notification.js'
import { z } from '../../validator.js'
import { DocumentResponse } from '../envelope.js'

/** A notification of the signed-in account. */
export const AccountNotificationShowResponse = DocumentResponse.extend({
  userId: z.string(),
  type: z.enum(NOTIFICATION_TYPE),
  title: z.string(),
  body: z.string().nullable(),
  action: z.custom<NotificationAction>(),
  source: z.custom<NotificationSource>(),
  actorUserId: z.string().nullable(),
  read: z.boolean(),
  readAt: z.string().nullable(),
})
export type AccountNotificationShowResponse = z.infer<
  typeof AccountNotificationShowResponse
>
