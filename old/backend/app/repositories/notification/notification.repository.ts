import type {
  Notification as NotificationRecord,
  Merge,
} from '@lowcodejs/shared'

import type { NotificationCreateInput } from '#domain/notification/notification.entity'
import { Notification } from '#domain/notification/notification.entity'

/**
 * One notification for each recipient, all with the same content. The
 * recipients come already decided (deduplicated, without the actor, members
 * of the workspace only): the repository only writes them.
 */
export type NotificationDelivery = Merge<
  Omit<NotificationCreateInput, 'id' | 'userId'>,
  { readonly recipients: ReadonlyArray<string> }
>

/** The filter of a user's list: the trash stays out. */
export type NotificationOwnedCriteria = {
  readonly userId: string
  readonly unreadOnly: boolean
}

/** A page of a user's list, the most recent first. */
export type NotificationOwnedPageCriteria = Merge<
  NotificationOwnedCriteria,
  { readonly skip: number; readonly limit: number }
>

/**
 * The in-app notifications of the current workspace (`domain.md` §5). The
 * reads of the routes are scoped to the owner and leave the trash out:
 * another user's notification answers `null`, like a missing one
 * (`domain.md` §5.1). Only `detail`, after a write the owner made, reads by id.
 */
export abstract class NotificationRepository {
  /** A fresh id for `Notification.create`. */
  abstract nextId(): string

  /**
   * Inserts one notification per recipient and answers them as stored, for
   * the socket. An empty list writes nothing.
   */
  abstract deliver(
    delivery: NotificationDelivery,
  ): Promise<NotificationRecord[]>

  abstract findActiveOwned(
    id: string,
    userId: string,
  ): Promise<Notification | null>

  /** Writes the read and trash state of the notification. */
  abstract save(notification: Notification): Promise<void>

  /** Marks every live unread notification of the user read; how many changed. */
  abstract markAllAsRead(userId: string, at: Date): Promise<number>

  /** The notification as the routes answer it, trash included. */
  abstract detail(id: string): Promise<NotificationRecord | null>

  abstract countOwned(criteria: NotificationOwnedCriteria): Promise<number>

  abstract pageOwned(
    criteria: NotificationOwnedPageCriteria,
  ): Promise<NotificationRecord[]>

  /** The notifications a delivery is born as, one per recipient, in order. */
  protected compose(delivery: NotificationDelivery): Notification[] {
    return delivery.recipients.map((userId) =>
      Notification.create({
        id: this.nextId(),
        userId,
        type: delivery.type,
        title: delivery.title,
        body: delivery.body,
        action: delivery.action,
        source: delivery.source,
        actorUserId: delivery.actorUserId,
      }),
    )
  }
}
