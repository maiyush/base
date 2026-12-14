import type { Notification } from '@lowcodejs/shared'

import type { Paginated } from '#core/response'

/**
 * Notification read models → the response shapes of the notification
 * actions. Field by field: a column added to the document is not published
 * until it is named here (`backend.md`, "o que sai do use-case").
 */
export class NotificationPresenter {
  static show(notification: Notification): Notification {
    return {
      _id: notification._id,
      userId: notification.userId,
      type: notification.type,
      title: notification.title,
      body: notification.body,
      action: notification.action,
      source: notification.source,
      actorUserId: notification.actorUserId,
      read: notification.read,
      readAt: notification.readAt,
      trashed: notification.trashed,
      trashedAt: notification.trashedAt,
      createdAt: notification.createdAt,
      updatedAt: notification.updatedAt,
    }
  }

  static paginated(page: Paginated<Notification>): Paginated<Notification> {
    return {
      data: page.data.map((notification) =>
        NotificationPresenter.show(notification),
      ),
      meta: page.meta,
    }
  }
}
