import { type RelationshipSide } from '@lowcodejs/shared'
import type { RelationshipDefinition as RelationshipDefinitionRecord } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { ObjectId, type Document } from 'mongodb'

import { RelationshipDefinition } from '#domain/relationship-definition/relationship-definition.entity'
import { RELATIONSHIP_DEFINITION_MODEL } from '#models/relationship-definition'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { ObjectIds } from '#repositories/shared/object-id'
import type { ScopedCollection } from '#repositories/shared/scoped-collection'

import type { RelationshipDefinitionEnds } from './relationship-definition.repository'
import { RelationshipDefinitionRepository } from './relationship-definition.repository'

/**
 * The `relationship-definitions` collection of the current workspace. Private
 * to the repository: nothing outside sees the collection
 * (`backend-fastify.md` §4).
 */
class RelationshipDefinitionDocuments extends MongoDocuments<RelationshipDefinitionRecord> {
  constructor() {
    super(Database.systemDb, RELATIONSHIP_DEFINITION_MODEL)
  }
}

/** `$ne: true`, not `false`: an old document may not have the field. */
const ACTIVE = { trashed: { $ne: true } } as const

@Service()
export default class RelationshipDefinitionMongoRepository extends RelationshipDefinitionRepository {
  private readonly documents = new RelationshipDefinitionDocuments()

  private collection(): ScopedCollection {
    return this.documents.collection()
  }

  nextId(): string {
    return new ObjectId().toHexString()
  }

  async findActiveById(id: string): Promise<RelationshipDefinition | null> {
    const stored = await this.findActiveDocument(id)
    if (!stored) return null
    return this.toEntity(stored)
  }

  async findActiveDocument(
    id: string,
  ): Promise<RelationshipDefinitionRecord | null> {
    const doc = await this.collection().findOne({ _id: id, ...ACTIVE })
    return this.documents.entityOrNull(doc)
  }

  async findActiveBySourceField(
    fieldId: string,
  ): Promise<RelationshipDefinitionRecord | null> {
    const doc = await this.collection().findOne({
      ...ACTIVE,
      'source.field._id': fieldId,
    })
    return this.documents.entityOrNull(doc)
  }

  async listActive(): Promise<RelationshipDefinitionRecord[]> {
    const docs = await this.collection().find(ACTIVE).toArray()
    return this.documents.entities(docs)
  }

  async listTouchingTable(
    tableId: string,
  ): Promise<RelationshipDefinitionRecord[]> {
    const docs = await this.collection()
      .find(this.touchingTable(tableId))
      .toArray()
    return this.documents.entities(docs)
  }

  async hasTouchingTable(tableId: string): Promise<boolean> {
    const count = await this.collection().countDocuments(
      this.touchingTable(tableId),
    )
    return count > 0
  }

  async create(
    definition: RelationshipDefinition,
  ): Promise<RelationshipDefinitionRecord> {
    return this.documents.create({
      _id: ObjectIds.toObjectId(definition.id),
      ...this.toDocument(definition),
    })
  }

  async save(
    definition: RelationshipDefinition,
  ): Promise<RelationshipDefinitionRecord | null> {
    const doc = await this.collection().findOneAndUpdate(
      { _id: definition.id },
      { $set: this.toDocument(definition) },
    )
    return this.documents.entityOrNull(doc)
  }

  async configureEnds(
    id: string,
    ends: RelationshipDefinitionEnds,
  ): Promise<void> {
    await this.collection().updateOne(
      { _id: id },
      {
        $set: {
          onDelete: ends.onDelete,
          source: ends.source,
          target: ends.target,
        },
      },
    )
  }

  async repointTableSlug(
    side: RelationshipSide,
    tableId: string,
    slug: string,
  ): Promise<void> {
    await this.collection().updateMany(
      { [`${side}.table._id`]: tableId },
      { $set: { [`${side}.table.slug`]: slug } },
    )
  }

  async trash(id: string, at: Date): Promise<void> {
    await this.collection().updateOne(
      { _id: id },
      { $set: { trashed: true, trashedAt: at } },
    )
  }

  async delete(id: string): Promise<void> {
    await this.collection().deleteOne({ _id: id })
  }

  private touchingTable(tableId: string): Document {
    return {
      ...ACTIVE,
      $or: [{ 'source.table._id': tableId }, { 'target.table._id': tableId }],
    }
  }

  private toEntity(
    stored: RelationshipDefinitionRecord,
  ): RelationshipDefinition {
    return RelationshipDefinition.restore({
      id: stored._id,
      name: stored.name,
      source: stored.source,
      target: stored.target,
      onDelete: stored.onDelete,
      trashed: stored.trashed === true,
      trashedAt: stored.trashedAt ?? null,
      createdAt: stored.createdAt,
      updatedAt: stored.updatedAt ?? null,
    })
  }

  /** The fields the entity owns; the trash goes through `trash`. */
  private toDocument(definition: RelationshipDefinition): Document {
    const state = definition.snapshot()
    return {
      name: state.name,
      source: state.source,
      target: state.target,
      onDelete: state.onDelete,
    }
  }
}
