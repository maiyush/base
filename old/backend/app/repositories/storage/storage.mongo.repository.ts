import {
  STORAGE_MIGRATION_STATUS,
  STORAGE_OPTIMIZATION,
  STORAGE_STATUS,
} from '@lowcodejs/shared'
import type {
  Storage as StorageRecord,
  TStorageLocation,
  TStorageMigrationStatus,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { ObjectId, type Document, type WithId } from 'mongodb'

import { Storage } from '#domain/storage/storage.entity'
import { STORAGE_MODEL } from '#models/storage'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { ObjectIds } from '#repositories/shared/object-id'
import type { ScopedCollection } from '#repositories/shared/scoped-collection'

import type {
  StorageChangesCriteria,
  StorageOwnerScope,
  StorageReaderScope,
  StorageStoredInput,
} from './storage.repository'
import { StorageRepository } from './storage.repository'

/**
 * The `storage` collection of the current workspace. Private to the
 * repository: nothing outside sees the collection (`backend-fastify.md` §4).
 */
class StorageDocuments extends MongoDocuments<StorageRecord> {
  constructor() {
    super(Database.systemDb, STORAGE_MODEL)
  }
}

/** The page of the id sweeps of the migration. */
const ID_PAGE_SIZE = 500

@Service()
export default class StorageMongoRepository extends StorageRepository {
  private readonly documents = new StorageDocuments()

  private collection(): ScopedCollection {
    return this.documents.collection()
  }

  nextId(): string {
    return new ObjectId().toHexString()
  }

  async create(storage: Storage): Promise<void> {
    await this.collection().insertOne({
      _id: ObjectIds.toObjectId(storage.id),
      ...this.toDocument(storage),
    })
  }

  async recordStored(input: StorageStoredInput): Promise<string> {
    const storage = Storage.stored({ id: this.nextId(), ...input })
    await this.create(storage)
    return storage.id
  }

  async claimCompletion(storage: Storage): Promise<StorageRecord | null> {
    const state = storage.snapshot()
    const claimed = await this.collection().findOneAndUpdate(
      { _id: storage.id, status: STORAGE_STATUS.PENDING },
      {
        $set: {
          status: state.status,
          size: state.size,
          uploadId: state.uploadId,
        },
      },
    )
    return this.view(claimed)
  }

  async detail(id: string): Promise<StorageRecord | null> {
    return this.view(await this.collection().findOne({ _id: id }))
  }

  async findActive(id: string): Promise<StorageRecord | null> {
    return this.view(
      await this.collection().findOne({ _id: id, trashed: false }),
    )
  }

  async findActiveByFilename(filename: string): Promise<StorageRecord | null> {
    return this.view(
      await this.collection().findOne({ filename, trashed: false }),
    )
  }

  async findPendingOwned(scope: StorageOwnerScope): Promise<Storage | null> {
    const found = await this.collection().findOne({
      _id: scope.id,
      owner: scope.owner,
      status: STORAGE_STATUS.PENDING,
      trashed: false,
    })
    if (!found) return null
    return this.toEntity(found)
  }

  async findUploaded(scope: StorageReaderScope): Promise<StorageRecord | null> {
    return this.view(
      await this.collection().findOne({
        ...this.readable(scope),
        status: STORAGE_STATUS.UPLOADED,
      }),
    )
  }

  async findVisible(scope: StorageReaderScope): Promise<StorageRecord | null> {
    return this.view(await this.collection().findOne(this.readable(scope)))
  }

  async hasSettledOwned(scope: StorageOwnerScope): Promise<boolean> {
    const settled = await this.collection().countDocuments({
      _id: scope.id,
      owner: scope.owner,
      status: { $ne: STORAGE_STATUS.PENDING },
    })
    return settled > 0
  }

  async uploadedOwnedIds(
    ids: ReadonlyArray<string>,
    owner: string,
  ): Promise<Set<string>> {
    const owned = new Set<string>()
    if (ids.length === 0) return owned
    const documents = await this.collection()
      .find(
        {
          _id: { $in: [...ids] },
          owner,
          status: STORAGE_STATUS.UPLOADED,
          trashed: false,
        },
        { projection: { _id: 1 } },
      )
      .toArray()
    for (const document of documents) owned.add(document._id.toString())
    return owned
  }

  async listChanges(
    criteria: StorageChangesCriteria,
  ): Promise<StorageRecord[]> {
    const filter: Document = { status: { $ne: STORAGE_STATUS.PENDING } }
    if (criteria.owner !== null) filter.owner = criteria.owner
    if (criteria.since) filter.updatedAt = { $gt: criteria.since }

    // `updatedAt` covers the three cases: the collection stamps it on create,
    // on change and on soft delete, so one index answers the query.
    const documents = await this.collection()
      .find(filter, { sort: { updatedAt: 1 }, limit: criteria.limit })
      .toArray()
    return this.documents.entities(documents)
  }

  async listPendingCreatedBefore(cutoff: Date): Promise<StorageRecord[]> {
    const documents = await this.collection()
      .find({ status: STORAGE_STATUS.PENDING, createdAt: { $lt: cutoff } })
      .toArray()
    return this.documents.entities(documents)
  }

  async markOrphaned(ids: ReadonlyArray<string>, at: Date): Promise<void> {
    if (ids.length === 0) return
    await this.collection().updateMany(
      { _id: { $in: [...ids] }, orphanedAt: null },
      { $set: { orphanedAt: at } },
    )
  }

  async listOrphanedBefore(cutoff: Date): Promise<StorageRecord[]> {
    const documents = await this.collection()
      .find({ orphanedAt: { $lt: cutoff } })
      .toArray()
    return this.documents.entities(documents)
  }

  async clearOrphaned(id: string): Promise<void> {
    await this.collection().updateOne(
      { _id: id },
      { $set: { orphanedAt: null } },
    )
  }

  async listOfWorkspace(workspaceId: string): Promise<StorageRecord[]> {
    // The id in both forms, string and ObjectId: older documents carry either.
    const documents = await this.collection()
      .find({ workspace: { $in: [workspaceId, new ObjectId(workspaceId)] } })
      .toArray()
    return this.documents.entities(documents)
  }

  async findAwaitingOptimization(id: string): Promise<StorageRecord | null> {
    return this.view(
      await this.collection().findOne({
        _id: id,
        status: STORAGE_STATUS.UPLOADED,
        optimization: STORAGE_OPTIMIZATION.PENDING,
        trashed: false,
      }),
    )
  }

  async recordOptimized(
    id: string,
    size: number,
  ): Promise<StorageRecord | null> {
    return this.view(
      await this.collection().findOneAndUpdate(
        { _id: id },
        {
          $set: {
            size,
            mimetype: 'image/webp',
            optimization: STORAGE_OPTIMIZATION.DONE,
          },
        },
      ),
    )
  }

  async recordOptimizationFailed(id: string): Promise<StorageRecord | null> {
    return this.view(
      await this.collection().findOneAndUpdate(
        { _id: id },
        { $set: { optimization: STORAGE_OPTIMIZATION.FAILED } },
      ),
    )
  }

  async markMigrating(id: string, source: TStorageLocation): Promise<void> {
    await this.collection().updateOne(
      { _id: id },
      {
        $set: {
          location: source,
          migration_status: STORAGE_MIGRATION_STATUS.IN_PROGRESS,
        },
      },
    )
  }

  async markMigrated(
    id: string,
    target: TStorageLocation,
    at: Date,
  ): Promise<void> {
    await this.collection().updateOne(
      { _id: id },
      {
        $set: {
          location: target,
          migration_status: STORAGE_MIGRATION_STATUS.IDLE,
          migrated_at: at,
        },
      },
    )
  }

  async markMigrationFailed(
    id: string,
    source: TStorageLocation,
  ): Promise<void> {
    await this.collection().updateOne(
      { _id: id },
      {
        $set: {
          location: source,
          migration_status: STORAGE_MIGRATION_STATUS.FAILED,
        },
      },
    )
  }

  async failInterruptedMigrations(): Promise<number> {
    const result = await this.collection().updateMany(
      { migration_status: STORAGE_MIGRATION_STATUS.IN_PROGRESS },
      { $set: { migration_status: STORAGE_MIGRATION_STATUS.FAILED } },
    )
    return result.modifiedCount
  }

  async countAtLocation(location: TStorageLocation): Promise<number> {
    return this.collection().countDocuments({ location })
  }

  async countMigratedTo(location: TStorageLocation): Promise<number> {
    return this.collection().countDocuments({
      location,
      migrated_at: { $ne: null },
    })
  }

  async countByMigrationStatus(
    status: TStorageMigrationStatus,
  ): Promise<number> {
    return this.collection().countDocuments({ migration_status: status })
  }

  async idsAtLocation(location: TStorageLocation): Promise<string[]> {
    return this.collectIds({ location })
  }

  async idsWithFailedMigration(): Promise<string[]> {
    return this.collectIds({
      migration_status: STORAGE_MIGRATION_STATUS.FAILED,
    })
  }

  async delete(id: string): Promise<void> {
    await this.collection().deleteOne({ _id: id })
  }

  async deletePending(id: string): Promise<boolean> {
    const deleted = await this.collection().deleteOne({
      _id: id,
      status: STORAGE_STATUS.PENDING,
    })
    return deleted.deletedCount > 0
  }

  /**
   * Every id matching `filter`, in pages of 500. The `sort` is not decoration:
   * without one the server promises no order between two queries, and `skip`
   * starts skipping arbitrary documents (driver doc,
   * `crud/query/specify-documents-to-return`). In the migration that is a file
   * never copied and another copied twice; in the cleanup, a file left on the
   * old driver for good. `_id` orders and breaks ties alone.
   */
  private async collectIds(filter: Document): Promise<string[]> {
    const ids: string[] = []
    let page = 1

    while (true) {
      const docs = await this.collection()
        .find(filter, {
          sort: { _id: 1 },
          skip: (page - 1) * ID_PAGE_SIZE,
          limit: ID_PAGE_SIZE,
        })
        .toArray()
      if (docs.length === 0) break
      for (const doc of docs) ids.push(doc._id.toString())
      if (docs.length < ID_PAGE_SIZE) break
      page++
    }

    return ids
  }

  /** The reader's own file, or anyone's for the privileged one; live only. */
  private readable(scope: StorageReaderScope): Document {
    const filter: Document = { _id: scope.id, trashed: false }
    if (scope.owner !== null) filter.owner = scope.owner
    return filter
  }

  private view(doc: WithId<Document> | null): StorageRecord | null {
    if (!doc) return null
    return this.documents.entity(doc)
  }

  private toEntity(doc: WithId<Document>): Storage {
    const item = this.documents.entity(doc)
    return Storage.restore({
      id: item._id,
      filename: item.filename,
      mimetype: item.mimetype,
      originalName: item.originalName,
      size: item.size,
      location: item.location,
      status: item.status,
      uploadId: item.uploadId,
      partSize: item.partSize,
      optimization: item.optimization,
      owner: item.owner,
    })
  }

  private toDocument(storage: Storage): Document {
    const state = storage.snapshot()
    return {
      filename: state.filename,
      mimetype: state.mimetype,
      originalName: state.originalName,
      size: state.size,
      location: state.location,
      status: state.status,
      uploadId: state.uploadId,
      partSize: state.partSize,
      optimization: state.optimization,
      owner: ObjectIds.toObjectIdOrNull(state.owner),
    }
  }
}
