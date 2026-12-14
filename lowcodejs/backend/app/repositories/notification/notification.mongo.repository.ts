import type {
  Notification as NotificationRecord,
  QueryFilter,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { ObjectId, type Document, type WithId } from 'mongodb'

import { Notification } from '#domain/notification/notification.entity'
import { NOTIFICATION_MODEL } from '#models/notification'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { ObjectIds } from '#repositories/shared/object-id'
import type { ScopedCollection } from '#repositories/shared/scoped-collection'

import type {
  NotificationDelivery,
  NotificationOwnedCriteria,
  NotificationOwnedPageCriteria,
} from './notification.repository'
import { NotificationRepository } from './notification.repository'

/**
 * The `notifications` collection of the current workspace. Private to the
 * repository: nothing outside sees the collection (`backend-fastify.md` §4).
 */
class NotificationDocuments extends MongoDocuments<NotificationRecord> {
  constructor() {
    super(Database.systemDb, NOTIFICATION_MODEL)
  }
}

@Service()
export default class NotificationMongoRepository extends NotificationRepository {
  private readonly documents = new NotificationDocuments()

  private collection(): ScopedCollection {
    return this.documents.collection()
  }

  nextId(): string {
    return new ObjectId().toHexString()
  }

  async deliver(delivery: NotificationDelivery): Promise<NotificationRecord[]> {
    const notifications = this.compose(delivery)
    if (notifications.length === 0) return []

    const collection = this.collection()
    const inserted = await collection.insertMany(
      notifications.map((notification) => ({
        _id: ObjectIds.toObjectId(notification.id),
        ...this.toNewDocument(notification),
      })),
    )
    // The driver answers only the ids; the whole notification (with the
    // workspace stamp and the timestamps) is read back for the socket.
    const docs = await collection
      .find({ _id: { $in: Object.values(inserted.insertedIds) } })
      .toArray()

    return this.documents.entities(docs)
  }

  async findActiveOwned(
    id: string,
    userId: string,
  ): Promise<Notification | null> {
    const doc = await this.collection().findOne({
      _id: id,
      userId,
      trashed: false,
    })
    if (!doc) return null
    return this.toEntity(doc)
  }

  async save(notification: Notification): Promise<void> {
    const state = notification.snapshot()
    await this.collection().updateOne(
      { _id: notification.id },
      {
        $set: {
          read: state.read,
          readAt: state.readAt,
          trashed: state.trashed,
          trashedAt: state.trashedAt,
        },
      },
    )
  }

  async markAllAsRead(userId: string, at: Date): Promise<number> {
    const result = await this.collection().updateMany(
      { userId, read: false, trashed: false },
      { $set: { read: true, readAt: at } },
    )
    return result.modifiedCount
  }

  async detail(id: string): Promise<NotificationRecord | null> {
    return this.documents.read({ _id: id })
  }

  async countOwned(criteria: NotificationOwnedCriteria): Promise<number> {
    return this.collection().countDocuments(this.ownedFilter(criteria))
  }

  async pageOwned(
    criteria: NotificationOwnedPageCriteria,
  ): Promise<NotificationRecord[]> {
    const docs = await this.collection()
      .find(this.ownedFilter(criteria), {
        sort: { createdAt: -1 },
        skip: criteria.skip,
        limit: criteria.limit,
      })
      .toArray()
    return this.documents.entities(docs)
  }

  private ownedFilter(criteria: NotificationOwnedCriteria): QueryFilter {
    const where: QueryFilter = { userId: criteria.userId, trashed: false }
    if (criteria.unreadOnly) where.read = false
    return where
  }

  private toEntity(doc: WithId<Document>): Notification {
    const item = this.documents.entity(doc)
    return Notification.restore({
      id: item._id,
      userId: item.userId,
      type: item.type,
      title: item.title,
      body: item.body,
      action: item.action,
      source: item.source,
      actorUserId: item.actorUserId,
      read: item.read,
      readAt: item.readAt,
      trashed: item.trashed,
      trashedAt: item.trashedAt,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    })
  }

  /**
   * The document a new notification is inserted as. Trash and timestamps are
   * left to the collection's defaults, as the insert always did.
   */
  private toNewDocument(notification: Notification): Document {
    const state = notification.snapshot()
    return {
      userId: state.userId,
      type: state.type,
      title: state.title,
      body: state.body,
      action: state.action,
      source: state.source,
      actorUserId: state.actorUserId,
      read: state.read,
      readAt: state.readAt,
    }
  }
}
