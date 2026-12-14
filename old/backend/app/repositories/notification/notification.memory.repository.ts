import type { Notification as NotificationRecord } from '@lowcodejs/shared'

import type { NotificationProps } from '#domain/notification/notification.entity'
import { Notification } from '#domain/notification/notification.entity'

import type {
  NotificationDelivery,
  NotificationOwnedCriteria,
  NotificationOwnedPageCriteria,
} from './notification.repository'
import { NotificationRepository } from './notification.repository'

/**
 * `NotificationRepository` over a `Map`, for the unit specs (`domain.md`
 * §5.3). Every write and read goes through `structuredClone`, so a spec never
 * changes the "database" by reference.
 */
export class NotificationMemoryRepository extends NotificationRepository {
  private readonly rows = new Map<string, NotificationProps>()
  private sequence = 0
  private clock = 0

  nextId(): string {
    this.sequence += 1
    return this.sequence.toString(16).padStart(24, '0')
  }

  async deliver(delivery: NotificationDelivery): Promise<NotificationRecord[]> {
    const views: NotificationRecord[] = []
    for (const notification of this.compose(delivery)) {
      const at = this.tick()
      const row = {
        ...structuredClone(notification.snapshot()),
        createdAt: at,
        updatedAt: at,
      }
      this.rows.set(row.id, row)
      views.push(this.view(row))
    }
    return views
  }

  async findActiveOwned(
    id: string,
    userId: string,
  ): Promise<Notification | null> {
    const [row] = this.where(
      (item) => item.id === id && item.userId === userId && !item.trashed,
    )
    if (!row) return null
    return Notification.restore(structuredClone(row))
  }

  async save(notification: Notification): Promise<void> {
    const current = this.rows.get(notification.id)
    if (!current) return
    const state = notification.snapshot()
    this.rows.set(notification.id, {
      ...current,
      read: state.read,
      readAt: state.readAt,
      trashed: state.trashed,
      trashedAt: state.trashedAt,
      updatedAt: this.tick(),
    })
  }

  async markAllAsRead(userId: string, at: Date): Promise<number> {
    const rows = this.where(
      (row) => row.userId === userId && !row.read && !row.trashed,
    )
    for (const row of rows) {
      row.read = true
      row.readAt = at
      this.rows.set(row.id, { ...row, updatedAt: this.tick() })
    }
    return rows.length
  }

  async detail(id: string): Promise<NotificationRecord | null> {
    const row = this.rows.get(id)
    if (!row) return null
    return this.view(row)
  }

  async countOwned(criteria: NotificationOwnedCriteria): Promise<number> {
    return this.owned(criteria).length
  }

  async pageOwned(
    criteria: NotificationOwnedPageCriteria,
  ): Promise<NotificationRecord[]> {
    return this.owned(criteria)
      .sort((a, b) => this.stampOf(b) - this.stampOf(a))
      .slice(criteria.skip, criteria.skip + criteria.limit)
      .map((row) => this.view(row))
  }

  /** A strictly increasing clock: two writes never share a stamp. */
  private tick(): Date {
    this.clock += 1
    return new Date(Date.UTC(2026, 0, 1) + this.clock)
  }

  private stampOf(row: NotificationProps): number {
    return row.createdAt?.getTime() ?? 0
  }

  private where(
    predicate: (row: NotificationProps) => boolean,
  ): NotificationProps[] {
    return [...this.rows.values()].filter(predicate)
  }

  private owned(criteria: NotificationOwnedCriteria): NotificationProps[] {
    return this.where(
      (row) =>
        row.userId === criteria.userId &&
        !row.trashed &&
        (!criteria.unreadOnly || !row.read),
    )
  }

  private view(row: NotificationProps): NotificationRecord {
    const state = structuredClone(row)
    return {
      _id: state.id,
      userId: state.userId,
      type: state.type,
      title: state.title,
      body: state.body,
      action: state.action,
      source: state.source,
      actorUserId: state.actorUserId,
      read: state.read,
      readAt: state.readAt,
      trashed: state.trashed,
      trashedAt: state.trashedAt,
      createdAt: state.createdAt ?? new Date(0),
      updatedAt: state.updatedAt,
    }
  }
}
