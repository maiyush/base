import { TABLE_IMPORT_STATUS } from '@lowcodejs/shared'
import type {
  TableImport as TableImportRecord,
  TableImportCounters,
  TTableImportStep,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { ObjectId, type Document } from 'mongodb'

import type { TableImportRun } from '#domain/table-import/table-import.entity'
import { TableImport } from '#domain/table-import/table-import.entity'
import { TABLE_IMPORT_MODEL } from '#models/table-import'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { ObjectIds } from '#repositories/shared/object-id'
import type { ScopedCollection } from '#repositories/shared/scoped-collection'

import type { TableImportOwnerScope } from './table-import.repository'
import { TableImportRepository } from './table-import.repository'

/**
 * The `table-imports` collection of the current workspace. Private to the
 * repository: nothing outside sees the collection (`backend-fastify.md` §4).
 */
class TableImportDocuments extends MongoDocuments<TableImportRecord> {
  constructor() {
    super(Database.systemDb, TABLE_IMPORT_MODEL)
  }
}

@Service()
export default class TableImportMongoRepository extends TableImportRepository {
  private readonly documents = new TableImportDocuments()

  private collection(): ScopedCollection {
    return this.documents.collection()
  }

  nextId(): string {
    return new ObjectId().toHexString()
  }

  async create(tableImport: TableImport): Promise<void> {
    await this.collection().insertOne({
      _id: ObjectIds.toObjectId(tableImport.id),
      ...this.toNewDocument(tableImport),
    })
  }

  async findOwned(scope: TableImportOwnerScope): Promise<TableImport | null> {
    const found = await this.detailOwned(scope)
    if (!found) return null
    return this.toEntity(found)
  }

  async detailOwned(
    scope: TableImportOwnerScope,
  ): Promise<TableImportRecord | null> {
    return this.documents.entityOrNull(
      await this.collection().findOne({
        _id: scope.id,
        owner: scope.owner,
        trashed: false,
      }),
    )
  }

  async findActiveView(id: string): Promise<TableImportRecord | null> {
    return this.documents.entityOrNull(
      await this.collection().findOne({ _id: id, trashed: false }),
    )
  }

  async detail(id: string): Promise<TableImportRecord | null> {
    return this.documents.entityOrNull(
      await this.collection().findOne({ _id: id }),
    )
  }

  async saveReading(tableImport: TableImport): Promise<void> {
    const state = tableImport.snapshot()
    await this.collection().updateOne(
      { _id: tableImport.id },
      {
        $set: {
          selectedSheetId: state.selectedSheetId,
          delimiter: state.delimiter,
          encoding: state.encoding,
          headerRowIndex: state.headerRowIndex,
          totalRows: state.totalRows,
        },
      },
    )
  }

  async claimPlan(tableImport: TableImport): Promise<boolean> {
    const state = tableImport.snapshot()
    // A compound operation, atomic on the server
    // (https://www.mongodb.com/docs/drivers/node/current/crud/compound-operations/):
    // the job goes in with the same write that closes the door.
    const claimed = await this.collection().findOneAndUpdate(
      { _id: tableImport.id, jobId: null },
      {
        $set: {
          listName: state.listName,
          style: state.style,
          selectedSheetId: state.selectedSheetId,
          headerRowIndex: state.headerRowIndex,
          columns: state.columns,
          status: state.status,
          counters: state.counters,
          failures: state.failures,
          jobId: state.jobId,
        },
      },
      { returnDocument: 'after' },
    )
    return claimed !== null
  }

  async releaseJob(id: string): Promise<void> {
    await this.collection().updateOne({ _id: id }, { $set: { jobId: null } })
  }

  async recordProgress(
    id: string,
    step: TTableImportStep,
    counters: TableImportCounters,
  ): Promise<void> {
    await this.collection().updateOne(
      { _id: id, status: { $in: [...TableImport.PROGRESS_STATUSES] } },
      { $set: { status: TABLE_IMPORT_STATUS.RUNNING, step, counters } },
    )
  }

  async recordOutcome(id: string, run: TableImportRun): Promise<void> {
    await this.collection().updateOne(
      { _id: id },
      { $set: { ...TableImport.outcomeOf(run) } },
    )
  }

  async markFailed(id: string): Promise<void> {
    await this.collection().updateOne(
      { _id: id },
      { $set: { status: TABLE_IMPORT_STATUS.FAILED, step: null } },
    )
  }

  async releaseFile(id: string): Promise<void> {
    await this.collection().updateOne({ _id: id }, { $set: { storage: null } })
  }

  async listStale(before: Date, limit: number): Promise<TableImportRecord[]> {
    const docs = await this.collection()
      .find({ createdAt: { $lt: before } }, { limit })
      .toArray()
    return this.documents.entities(docs)
  }

  async delete(id: string): Promise<void> {
    await this.collection().deleteOne({ _id: id })
  }

  private toEntity(found: TableImportRecord): TableImport {
    return TableImport.restore({
      id: found._id,
      owner: found.owner,
      file: found.file,
      storage: found.storage,
      sheets: found.sheets,
      selectedSheetId: found.selectedSheetId,
      delimiter: found.delimiter,
      encoding: found.encoding,
      headerRowIndex: found.headerRowIndex,
      totalRows: found.totalRows,
      status: found.status,
      step: found.step,
      jobId: found.jobId,
      table: found.table,
      listName: found.listName,
      style: found.style,
      columns: found.columns,
      counters: found.counters,
      failures: found.failures,
      committedAt: found.committedAt,
    })
  }

  /**
   * The document a new session is inserted as: what the upload knows. The
   * rest (plan, progress, trash, stamps) takes the collection's defaults, as
   * the insert always did.
   */
  private toNewDocument(tableImport: TableImport): Document {
    const state = tableImport.snapshot()
    return {
      file: state.file,
      storage: state.storage,
      sheets: state.sheets,
      selectedSheetId: state.selectedSheetId,
      delimiter: state.delimiter,
      encoding: state.encoding,
      totalRows: state.totalRows,
      owner: state.owner,
    }
  }
}
