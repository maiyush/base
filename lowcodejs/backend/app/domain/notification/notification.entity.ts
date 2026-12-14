import { type NOTIFICATION_TYPE } from '@lowcodejs/shared'
import type {
  NotificationAction,
  NotificationSource,
  ValueOf,
} from '@lowcodejs/shared'

export type NotificationType = ValueOf<typeof NOTIFICATION_TYPE>

export type NotificationProps = {
  readonly id: string
  readonly userId: string
  readonly type: NotificationType
  readonly title: string
  readonly body: string | null
  readonly action: NotificationAction
  readonly source: NotificationSource
  readonly actorUserId: string | null
  read: boolean
  readAt: Date | null
  trashed: boolean
  trashedAt: Date | null
  readonly createdAt: Date | null
  readonly updatedAt: Date | null
}

/** What a notification is born with; the rest takes the stored defaults. */
export type NotificationCreateInput = {
  readonly id: string
  readonly userId: string
  readonly type: NotificationType
  readonly title: string
  readonly body?: string | null
  readonly action?: NotificationAction
  readonly source?: NotificationSource
  readonly actorUserId?: string | null
}

/**
 * An in-app notification addressed to one user. A thin entity (`domain.md`
 * §1, proportional intensity): nothing refuses it at birth nor on its two
 * transitions. Who receives it (deduplication, the actor left out, members of
 * the workspace only) is decided by the `NotificationService` before it is
 * born; persistence is the `NotificationRepository`.
 */
export class Notification {
  private constructor(private readonly props: NotificationProps) {}

  /** Born unread and live; `body`, `action`, `source` and actor default to `null`. */
  static create(input: NotificationCreateInput): Notification {
    return new Notification({
      id: input.id,
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body ?? null,
      action: input.action ?? null,
      source: input.source ?? null,
      actorUserId: input.actorUserId ?? null,
      read: false,
      readAt: null,
      trashed: false,
      trashedAt: null,
      createdAt: null,
      updatedAt: null,
    })
  }

  /** Rehydration by the repository: the stored data already passed the rules. */
  static restore(props: NotificationProps): Notification {
    return new Notification({ ...props })
  }

  /**
   * Marks it read at `at`. Reading again is not refused: the instant moves to
   * the last reading, as the route always answered.
   */
  markAsRead(at: Date): void {
    this.props.read = true
    this.props.readAt = at
  }

  /** Sends it to the trash: it leaves the list and the unread count. */
  sendToTrash(at: Date): void {
    this.props.trashed = true
    this.props.trashedAt = at
  }

  get id(): string {
    return this.props.id
  }

  snapshot(): Readonly<NotificationProps> {
    return { ...this.props }
  }
}
