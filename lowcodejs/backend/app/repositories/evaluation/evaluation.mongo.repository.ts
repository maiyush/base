import type { Evaluation as EvaluationRecord } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { ObjectId, type Document, type WithId } from 'mongodb'

import { Evaluation } from '#domain/evaluation/evaluation.entity'
import { EVALUATION_MODEL } from '#models/evaluation'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { ObjectIds } from '#repositories/shared/object-id'
import type { ScopedCollection } from '#repositories/shared/scoped-collection'

import { EvaluationRepository } from './evaluation.repository'

/**
 * The `evaluations` collection of the current workspace. Private to the
 * repository: nothing outside sees the collection (`backend-fastify.md` §4).
 * No read here answers a route, so nothing loads the `user` ref.
 */
class EvaluationDocuments extends MongoDocuments<EvaluationRecord> {
  constructor() {
    super(Database.systemDb, EVALUATION_MODEL)
  }
}

@Service()
export default class EvaluationMongoRepository extends EvaluationRepository {
  private readonly documents = new EvaluationDocuments()

  private collection(): ScopedCollection {
    return this.documents.collection()
  }

  nextId(): string {
    return new ObjectId().toHexString()
  }

  async findActiveByUserAmong(
    ids: ReadonlyArray<string>,
    user: string,
  ): Promise<Evaluation | null> {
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

  async create(evaluation: Evaluation): Promise<void> {
    await this.collection().insertOne({
      _id: ObjectIds.toObjectId(evaluation.id),
      ...this.toDocument(evaluation),
    })
  }

  async delete(id: string): Promise<void> {
    await this.collection().deleteOne({ _id: id })
  }

  private toEntity(doc: WithId<Document>): Evaluation {
    const item = this.documents.entity(doc)
    return Evaluation.restore({
      id: item._id,
      user: String(doc.user),
      value: item.value,
    })
  }

  private toDocument(evaluation: Evaluation): Document {
    const state = evaluation.snapshot()
    return { value: state.value, user: state.user }
  }
}
