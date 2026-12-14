import { Service } from 'fastify-decorators'

import type {
  ImportConnection,
  ImportConnectionDocument,
} from '#extensions/core/tools/installation-import/ir.types'
import { IMPORT_CONNECTION_MODEL } from '#extensions/core/tools/installation-import/models/import-connection'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'

import type {
  ImportConnectionSummary,
  ImportConnectionWrite,
} from './import-connection.repository'
import { ImportConnectionRepository } from './import-connection.repository'

/**
 * The `import-connections` collection. Private to the repository: nothing
 * outside sees the collection (`backend-fastify.md` §4).
 */
class ImportConnectionDocuments extends MongoDocuments<
  ImportConnection,
  ImportConnectionDocument
> {
  constructor() {
    super(Database.systemDb, IMPORT_CONNECTION_MODEL)
  }
}

@Service()
export default class ImportConnectionMongoRepository extends ImportConnectionRepository {
  private readonly documents = new ImportConnectionDocuments()

  async listOwnedForDatabase(
    owner: string,
    systemDatabase: string,
  ): Promise<ImportConnection[]> {
    const docs = await this.documents
      .collection()
      .find({ systemDatabase, owner, trashed: false }, { includeHidden: true })
      .toArray()
    return docs.map((doc) => this.documents.entityWithHidden(doc))
  }

  async create(
    data: ImportConnectionWrite & { systemDatabase: string; owner: string },
  ): Promise<ImportConnectionSummary> {
    return this.documents.create({ ...data })
  }

  async refresh(
    id: string,
    data: ImportConnectionWrite,
  ): Promise<ImportConnectionSummary | null> {
    const updated = await this.documents
      .collection()
      .findOneAndUpdate({ _id: id }, { $set: data })
    if (!updated) return null
    return this.documents.entity(updated)
  }

  async listOwned(owner: string): Promise<ImportConnectionSummary[]> {
    const docs = await this.documents
      .collection()
      .find({ trashed: false, owner }, { sort: { createdAt: -1 } })
      .toArray()
    return this.documents.entities(docs)
  }

  async findOwned(
    id: string,
    owner: string,
  ): Promise<ImportConnectionSummary | null> {
    const doc = await this.documents
      .collection()
      .findOne({ _id: id, owner, trashed: false })
    return this.documents.entityOrNull(doc)
  }

  async findOwnedWithUrl(
    id: string,
    owner: string,
  ): Promise<ImportConnection | null> {
    // `url` is `hidden`: only this path reads it, to open the connection.
    const doc = await this.documents
      .collection()
      .findOne({ _id: id, owner, trashed: false }, { includeHidden: true })
    if (!doc) return null
    return this.documents.entityWithHidden(doc)
  }
}
