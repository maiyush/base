import type { Reaction as ReactionRecord } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { ObjectId, type Document, type WithId } from 'mongodb'

import { Reaction } from '#domain/reaction/reaction.entity'
import { REACTION_MODEL } from '#models/reaction'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { ObjectIds } from '#repositories/shared/object-id'
import type { ScopedCollection } from '#repositories/shared/scoped-collection'

import { ReactionRepository } from './reaction.repository'

/**
 * The `reactions` collection of the current workspace. Private to the
 * repository: nothing outside sees the collection (`backend-fastify.md` §4).
 * No read here answers a route, so nothing loads the `user` ref.
 */
class ReactionDocuments extends MongoDocuments<ReactionRecord> {
  constructor() {
    super(Database.systemDb, REACTION_MODEL)
  }
}

@Service()
export default class ReactionMongoRepository extends ReactionRepository {
  private readonly documents = new ReactionDocuments()

  private collection(): ScopedCollection {
    return this.documents.collection()
  }

  nextId(): string {
    return new ObjectId().toHexString()
  }

  async findActiveByUserAmong(
    ids: ReadonlyArray<string>,
    user: string,
  ): Promise<Reaction | null> {
    // One lookup per id, in the row's order: the first live one of the user
    // is the one the swap replaces.
    for (const id of ids) {
      const found = await this.collection().findOne({
        _id: id,
        user,
        trashed: false,
      })
      if (found) return this.toEntity(found)
    }
    return null
  }

  async create(reaction: Reaction): Promise<void> {
    await this.collection().insertOne({
      _id: ObjectIds.toObjectId(reaction.id),
      ...this.toDocument(reaction),
    })
  }

  async delete(id: string): Promise<void> {
    await this.collection().deleteOne({ _id: id })
  }

  private toEntity(doc: WithId<Document>): Reaction {
    const item = this.documents.entity(doc)
    return Reaction.restore({
      id: item._id,
      user: String(doc.user),
      type: item.type,
    })
  }

  private toDocument(reaction: Reaction): Document {
    const state = reaction.snapshot()
    return { type: state.type, user: state.user }
  }
}
