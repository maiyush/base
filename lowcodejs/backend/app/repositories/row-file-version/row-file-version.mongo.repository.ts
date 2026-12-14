import type { RowFileVersion } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { ROW_FILE_VERSION_MODEL } from '#models/row-file-version'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import type { ScopedCollection } from '#repositories/shared/scoped-collection'

import type {
  RowFileVersionInput,
  RowFileVersionTarget,
} from './row-file-version.repository'
import { RowFileVersionRepository } from './row-file-version.repository'

/**
 * The `row-file-versions` collection of the current workspace. Private to the
 * repository (`backend-fastify.md` §4).
 */
class RowFileVersionDocuments extends MongoDocuments<RowFileVersion> {
  constructor() {
    super(Database.systemDb, ROW_FILE_VERSION_MODEL)
  }
}

@Service()
export default class RowFileVersionMongoRepository extends RowFileVersionRepository {
  private readonly documents = new RowFileVersionDocuments()

  async listOf(target: RowFileVersionTarget): Promise<RowFileVersion[]> {
    // `entities` and not `list`: the port answers ids, without loading the
    // storage and author references.
    const docs = await this.collection()
      .find(
        { table: target.table, row: target.row, field: target.field },
        { sort: { createdAt: -1 } },
      )
      .toArray()
    return this.documents.entities(docs)
  }

  async findOf(
    target: RowFileVersionTarget,
    id: string,
  ): Promise<RowFileVersion | null> {
    const doc = await this.collection().findOne({
      _id: id,
      table: target.table,
      row: target.row,
      field: target.field,
    })
    return this.documents.entityOrNull(doc)
  }

  async add(input: RowFileVersionInput): Promise<void> {
    await this.collection().insertOne({ ...input })
  }

  async remove(id: string): Promise<void> {
    await this.collection().deleteOne({ _id: id })
  }

  private collection(): ScopedCollection {
    return this.documents.collection()
  }
}
