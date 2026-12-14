import type { RowFavorite as RowFavoriteRecord } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { ROW_FAVORITE_MODEL } from '#models/row-favorite'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import type { ScopedCollection } from '#repositories/shared/scoped-collection'

import { RowFavoriteRepository } from './row-favorite.repository'

/**
 * The `row-favorites` collection of the current workspace. Private to the
 * repository: nothing outside sees the collection (`backend-fastify.md` §4).
 */
class RowFavoriteDocuments extends MongoDocuments<RowFavoriteRecord> {
  constructor() {
    super(Database.systemDb, ROW_FAVORITE_MODEL)
  }
}

@Service()
export default class RowFavoriteMongoRepository extends RowFavoriteRepository {
  private readonly documents = new RowFavoriteDocuments()

  async rowIdsOf(user: string, table: string): Promise<string[]> {
    const found = await this.collection()
      .find({ user, table }, { projection: { row: 1 } })
      .toArray()
    return found.map((doc) => String(doc.row))
  }

  async add(user: string, table: string, row: string): Promise<void> {
    // `upsert`: marking twice (double click, two tabs) does not hit the
    // unique index.
    await this.collection().updateOne(
      { user, table, row },
      { $setOnInsert: { user, table, row } },
      { upsert: true },
    )
  }

  async remove(user: string, table: string, row: string): Promise<void> {
    await this.collection().deleteOne({ user, table, row })
  }

  private collection(): ScopedCollection {
    return this.documents.collection()
  }
}
