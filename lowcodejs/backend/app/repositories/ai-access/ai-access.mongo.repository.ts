import type { AiAccess as AiAccessRecord } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { ObjectId, type Document, type WithId } from 'mongodb'

import { AiAccess } from '#domain/ai-access/ai-access.entity'
import { AI_ACCESS_MODEL } from '#models/ai-access'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { ObjectIds } from '#repositories/shared/object-id'
import type { ScopedCollection } from '#repositories/shared/scoped-collection'

import type {
  AiAccessListItem,
  AiAccessOwnedCriteria,
} from './ai-access.repository'
import { AiAccessRepository } from './ai-access.repository'

/**
 * The `ai-accesses` collection of the current workspace. Private to the
 * repository: nothing outside sees the collection (`backend-fastify.md` §4).
 */
class AiAccessDocuments extends MongoDocuments<AiAccessRecord> {
  constructor() {
    super(Database.systemDb, AI_ACCESS_MODEL)
  }
}

@Service()
export default class AiAccessMongoRepository extends AiAccessRepository {
  private readonly documents = new AiAccessDocuments()

  private collection(): ScopedCollection {
    return this.documents.collection()
  }

  nextId(): string {
    return new ObjectId().toHexString()
  }

  async create(access: AiAccess): Promise<void> {
    // The workspace comes from the scope of the request (`scoped: true`),
    // never from the payload.
    await this.collection().insertOne({
      _id: ObjectIds.toObjectId(access.id),
      ...this.toDocument(access),
    })
  }

  async findActiveByTokenHash(tokenHash: string): Promise<AiAccess | null> {
    // The lookup is by hash, so there is no variable-time secret comparison to
    // protect: the unique index resolves or it does not.
    return this.one({ tokenHash, trashed: false })
  }

  async findOwned(criteria: AiAccessOwnedCriteria): Promise<AiAccess | null> {
    return this.one({
      _id: criteria.id,
      table: criteria.table,
      user: criteria.user,
      trashed: false,
    })
  }

  async saveRevocation(access: AiAccess): Promise<boolean> {
    const state = access.snapshot()
    // `revokedAt: null` in the filter is what makes the revocation happen
    // once: of two concurrent requests, only one matches.
    const result = await this.collection().updateOne(
      {
        _id: state.id,
        table: state.table,
        user: state.user,
        trashed: false,
        revokedAt: null,
      },
      { $set: { revokedAt: state.revokedAt } },
    )
    return result.modifiedCount === 1
  }

  async listOwnedByTable(
    table: string,
    user: string,
  ): Promise<AiAccessListItem[]> {
    const docs = await this.collection()
      .find(
        { table, user, trashed: false },
        { sort: { createdAt: -1 }, projection: { tokenHash: 0 } },
      )
      .toArray()
    return this.documents.entities(docs).map((access) => ({
      _id: String(access._id),
      label: access.label,
      tokenPrefix: access.tokenPrefix,
      expiresAt: access.expiresAt,
      revokedAt: access.revokedAt,
      lastUsedAt: access.lastUsedAt,
      usageCount: access.usageCount,
    }))
  }

  async recordUse(id: string, at: Date): Promise<void> {
    await this.collection().updateOne(
      { _id: id },
      { $set: { lastUsedAt: at }, $inc: { usageCount: 1 } },
    )
  }

  private async one(filter: Document): Promise<AiAccess | null> {
    const doc = await this.collection().findOne(filter)
    if (!doc) return null
    return this.toEntity(doc)
  }

  private toEntity(doc: WithId<Document>): AiAccess {
    const item = this.documents.entity(doc)
    return AiAccess.restore({
      id: item._id,
      user: ObjectIds.idOf(item.user),
      table: ObjectIds.idOf(item.table),
      label: item.label,
      tokenHash: item.tokenHash,
      tokenPrefix: item.tokenPrefix,
      scopes: item.scopes,
      expiresAt: item.expiresAt,
      revokedAt: item.revokedAt,
      lastUsedAt: item.lastUsedAt,
      usageCount: item.usageCount,
      createdBy: ObjectIds.idOfOrNull(item.createdBy),
      trashed: item.trashed,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    })
  }

  /** The state a new credential writes; trash and stamps take the defaults. */
  private toDocument(access: AiAccess): Document {
    const state = access.snapshot()
    return {
      user: state.user,
      table: state.table,
      label: state.label,
      tokenHash: state.tokenHash,
      tokenPrefix: state.tokenPrefix,
      scopes: [...state.scopes],
      expiresAt: state.expiresAt,
      revokedAt: state.revokedAt,
      lastUsedAt: state.lastUsedAt,
      usageCount: state.usageCount,
      createdBy: state.createdBy,
    }
  }
}
