import { TOKEN_STATUS } from '@lowcodejs/shared'
import type { ValidationToken as ValidationTokenRecord } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { ObjectId, type Document, type WithId } from 'mongodb'

import type { ValidationTokenPurpose } from '#domain/validation-token/validation-token.entity'
import { ValidationToken } from '#domain/validation-token/validation-token.entity'
import { VALIDATION_TOKEN_MODEL } from '#models/validation-token'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { ObjectIds } from '#repositories/shared/object-id'
import type { ScopedCollection } from '#repositories/shared/scoped-collection'

import type {
  ValidationTokenCodeCriteria,
  ValidationTokenSpendCriteria,
} from './validation-token.repository'
import { ValidationTokenRepository } from './validation-token.repository'

/**
 * The `validation-tokens` collection, global by design (ADR 0004). Private to
 * the repository: nothing outside sees the collection (`backend-fastify.md`
 * §4). No read here answers a route, so nothing loads the `user` ref.
 */
class ValidationTokenDocuments extends MongoDocuments<ValidationTokenRecord> {
  constructor() {
    super(Database.systemDb, VALIDATION_TOKEN_MODEL)
  }
}

@Service()
export default class ValidationTokenMongoRepository extends ValidationTokenRepository {
  private readonly documents = new ValidationTokenDocuments()

  private collection(): ScopedCollection {
    return this.documents.collection()
  }

  nextId(): string {
    return new ObjectId().toHexString()
  }

  async create(token: ValidationToken): Promise<void> {
    await this.collection().insertOne({
      _id: ObjectIds.toObjectId(token.id),
      ...this.toDocument(token),
    })
  }

  async findByCode(
    criteria: ValidationTokenCodeCriteria,
  ): Promise<ValidationToken | null> {
    const found = await this.collection().findOne({
      user: criteria.user,
      code: criteria.code,
      purpose: criteria.purpose,
      trashed: false,
    })
    if (!found) return null
    return this.toEntity(found)
  }

  async save(token: ValidationToken): Promise<void> {
    await this.collection().updateOne(
      { _id: token.id },
      { $set: { status: token.snapshot().status } },
    )
  }

  async expireRequested(
    user: string,
    purpose: ValidationTokenPurpose,
  ): Promise<void> {
    await this.collection().updateMany(
      { user, purpose, status: TOKEN_STATUS.REQUESTED },
      { $set: { status: TOKEN_STATUS.EXPIRED } },
    )
  }

  async claim(token: ValidationToken): Promise<boolean> {
    const claimed = await this.collection().findOneAndUpdate(
      { _id: token.id, status: TOKEN_STATUS.REQUESTED },
      { $set: { status: token.snapshot().status } },
    )
    return claimed !== null
  }

  async spendValidated(
    criteria: ValidationTokenSpendCriteria,
  ): Promise<boolean> {
    // `findOneAndUpdate` is the whole claim in one step, as the driver docs
    // describe in "Compound Operations": reading and then marking would let
    // two concurrent requests spend the same code.
    const spent = await this.collection().findOneAndUpdate(
      {
        user: criteria.user,
        purpose: criteria.purpose,
        status: TOKEN_STATUS.VALIDATED,
        trashed: false,
        updatedAt: { $gte: criteria.validatedSince },
      },
      { $set: { status: TOKEN_STATUS.EXPIRED } },
      { sort: { updatedAt: -1 } },
    )
    return spent !== null
  }

  private toEntity(doc: WithId<Document>): ValidationToken {
    const item = this.documents.entity(doc)
    return ValidationToken.restore({
      id: item._id,
      user: String(doc.user),
      code: item.code,
      status: item.status,
      purpose: item.purpose,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    })
  }

  /** The code is stored as its HMAC; trash and stamps take the defaults. */
  private toDocument(token: ValidationToken): Document {
    const state = token.snapshot()
    return {
      code: state.code,
      status: state.status,
      purpose: state.purpose,
      user: state.user,
    }
  }
}
