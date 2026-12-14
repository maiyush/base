import { ROW_FILE_BATCH_STATUS } from '@lowcodejs/shared'
import type {
  RowFileBatch as RowFileBatchRecord,
  RowFileBatchCounters,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { ObjectId, type Document } from 'mongodb'

import { WriteRefusalError } from '#core/write-refusal'
import { RowFileBatch } from '#domain/row-file-batch/row-file-batch.entity'
import { ROW_FILE_BATCH_MODEL } from '#models/row-file-batch'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { ObjectIds } from '#repositories/shared/object-id'
import type { ScopedCollection } from '#repositories/shared/scoped-collection'

import type {
  RowFileBatchEntryStorage,
  RowFileBatchOutcome,
  RowFileBatchOwnerScope,
} from './row-file-batch.repository'
import { RowFileBatchRepository } from './row-file-batch.repository'

/**
 * The `row-file-batches` collection of the current workspace. Private to the
 * repository: nothing outside sees the collection (`backend-fastify.md` §4).
 */
class RowFileBatchDocuments extends MongoDocuments<RowFileBatchRecord> {
  constructor() {
    super(Database.systemDb, ROW_FILE_BATCH_MODEL)
  }
}

@Service()
export default class RowFileBatchMongoRepository extends RowFileBatchRepository {
  private readonly documents = new RowFileBatchDocuments()

  private collection(): ScopedCollection {
    return this.documents.collection()
  }

  nextId(): string {
    return new ObjectId().toHexString()
  }

  async findOwned(scope: RowFileBatchOwnerScope): Promise<RowFileBatch | null> {
    const batch = await this.detailOwned(scope)
    if (!batch) return null
    return this.toEntity(batch)
  }

  async detailOwned(
    scope: RowFileBatchOwnerScope,
  ): Promise<RowFileBatchRecord | null> {
    const batch = await this.findActiveView(scope.id)
    if (!batch) return null
    // Every refusal is the same `null`: confirming that the batch exists
    // already leaks someone else's work.
    if (batch.owner.toString() !== scope.owner) return null
    if (batch.table.toString() !== scope.table) return null
    return batch
  }

  async detail(id: string): Promise<RowFileBatchRecord | null> {
    return this.documents.entityOrNull(
      await this.collection().findOne({ _id: id }),
    )
  }

  async findActiveView(id: string): Promise<RowFileBatchRecord | null> {
    return this.documents.entityOrNull(
      await this.collection().findOne({ _id: id, trashed: false }),
    )
  }

  async create(batch: RowFileBatch): Promise<boolean> {
    try {
      await this.collection().insertOne({
        _id: ObjectIds.toObjectId(batch.id),
        ...this.toDocument(batch),
      })
      return true
    } catch (error) {
      if (WriteRefusalError.isDuplicateKey(error)) return false
      throw error
    }
  }

  async findByIdempotencyKey(
    owner: string,
    key: string,
  ): Promise<RowFileBatchRecord | null> {
    return this.documents.entityOrNull(
      await this.collection().findOne({ owner, idempotencyKey: key }),
    )
  }

  async savePlan(batch: RowFileBatch): Promise<void> {
    const state = batch.snapshot()
    await this.collection().updateOne(
      { _id: batch.id },
      {
        $set: {
          entries: state.entries,
          titleFieldId: state.titleFieldId,
          fileFieldId: state.fileFieldId,
          categoryFieldId: state.categoryFieldId,
          categoryIds: state.categoryIds,
          counters: state.counters,
        },
      },
    )
  }

  async claimJob(id: string, jobId: string): Promise<boolean> {
    const claimed = await this.collection().findOneAndUpdate(
      { _id: id, jobId: null },
      { $set: { jobId } },
      { returnDocument: 'after' },
    )
    return claimed !== null
  }

  async jobIdOf(id: string): Promise<string | null> {
    const found = await this.detail(id)
    return found?.jobId ?? null
  }

  async recordProgress(
    id: string,
    counters: RowFileBatchCounters,
  ): Promise<void> {
    await this.collection().updateOne(
      { _id: id, status: { $in: [...RowFileBatch.PROGRESS_STATUSES] } },
      { $set: { status: ROW_FILE_BATCH_STATUS.RUNNING, counters } },
    )
  }

  async recordOutcome(id: string, outcome: RowFileBatchOutcome): Promise<void> {
    await this.collection().updateOne(
      { _id: id },
      {
        $set: {
          status: outcome.status,
          archiveStorage: null,
          failures: outcome.failures,
          counters: outcome.counters,
          committedAt: outcome.committedAt,
        },
      },
    )
  }

  async markFailed(id: string): Promise<void> {
    await this.collection().updateOne(
      { _id: id },
      { $set: { status: ROW_FILE_BATCH_STATUS.FAILED } },
    )
  }

  async releaseArchive(id: string): Promise<void> {
    await this.collection().updateOne(
      { _id: id },
      { $set: { archiveStorage: null } },
    )
  }

  async recordEntryStorages(
    id: string,
    storages: ReadonlyArray<RowFileBatchEntryStorage>,
  ): Promise<void> {
    // One update for every entry, by position.
    const updates: Record<string, string> = {}
    for (const item of storages) {
      updates[`entries.${item.index}.storage`] = item.storage
    }
    await this.collection().updateOne({ _id: id }, { $set: updates })
  }

  async listStale(before: Date, limit: number): Promise<RowFileBatchRecord[]> {
    const docs = await this.collection()
      .find(
        {
          updatedAt: { $lt: before },
          status: { $ne: ROW_FILE_BATCH_STATUS.RUNNING },
        },
        { limit },
      )
      .toArray()
    return this.documents.entities(docs)
  }

  async delete(id: string): Promise<void> {
    await this.collection().deleteOne({ _id: id })
  }

  private toEntity(batch: RowFileBatchRecord): RowFileBatch {
    return RowFileBatch.restore({
      id: batch._id,
      table: batch.table,
      archiveStorage: batch.archiveStorage,
      entries: batch.entries,
      titleFieldId: batch.titleFieldId,
      fileFieldId: batch.fileFieldId,
      categoryFieldId: batch.categoryFieldId ?? null,
      categoryIds: batch.categoryIds ?? [],
      owner: batch.owner,
      status: batch.status,
      jobId: batch.jobId,
      idempotencyKey: batch.idempotencyKey ?? null,
      counters: batch.counters,
    })
  }

  private toDocument(batch: RowFileBatch): Document {
    const state = batch.snapshot()
    return {
      table: state.table,
      archiveStorage: state.archiveStorage,
      entries: state.entries,
      titleFieldId: state.titleFieldId,
      fileFieldId: state.fileFieldId,
      categoryFieldId: state.categoryFieldId,
      categoryIds: state.categoryIds,
      owner: state.owner,
      status: state.status,
      jobId: state.jobId,
      idempotencyKey: state.idempotencyKey,
      counters: state.counters,
    }
  }
}
