import type { UserMetadataGroup as UserMetadataGroupRecord } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { ObjectId, type Document } from 'mongodb'

import { UserMetadataGroup } from '#domain/user-metadata-group/user-metadata-group.entity'
import { USER_METADATA_GROUP_MODEL } from '#models/user-metadata-group'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { ObjectIds } from '#repositories/shared/object-id'

import { UserMetadataGroupRepository } from './user-metadata-group.repository'

/**
 * The `user-metadata-groups` collection. Private to the repository: nothing
 * outside sees the collection (`backend-fastify.md` §4).
 */
class UserMetadataGroupDocuments extends MongoDocuments<UserMetadataGroupRecord> {
  constructor() {
    super(Database.systemDb, USER_METADATA_GROUP_MODEL)
  }
}

@Service()
export default class UserMetadataGroupMongoRepository extends UserMetadataGroupRepository {
  private readonly documents = new UserMetadataGroupDocuments()

  nextId(): string {
    return new ObjectId().toHexString()
  }

  async findActiveById(id: string): Promise<UserMetadataGroup | null> {
    const doc = await this.documents
      .collection()
      .findOne({ _id: id, trashed: false })
    if (!doc) return null
    return this.toEntity(doc)
  }

  async listActive(): Promise<UserMetadataGroup[]> {
    const docs = await this.documents
      .collection()
      .find({ trashed: false }, { sort: { order: 'asc', name: 'asc' } })
      .toArray()
    return docs.map((doc) => this.toEntity(doc))
  }

  async detail(id: string): Promise<UserMetadataGroupRecord | null> {
    return this.documents.read({ _id: id, trashed: false })
  }

  async listActiveView(): Promise<UserMetadataGroupRecord[]> {
    return this.documents.list(
      { trashed: false },
      { sort: { order: 'asc', name: 'asc' } },
    )
  }

  async slugTaken(slug: string, exceptId?: string): Promise<boolean> {
    const taken = await this.documents
      .collection()
      .findOne({ slug, trashed: false })
    return Boolean(taken) && taken?._id.toString() !== exceptId
  }

  async create(group: UserMetadataGroup): Promise<void> {
    await this.documents.collection().insertOne({
      _id: ObjectIds.toObjectId(group.id),
      ...this.toDocument(group),
    })
  }

  async save(group: UserMetadataGroup): Promise<void> {
    await this.documents
      .collection()
      .updateOne({ _id: group.id }, { $set: this.toDocument(group) })
  }

  private toEntity(doc: Document): UserMetadataGroup {
    const item = this.documents.entity(doc)
    return UserMetadataGroup.restore({
      id: item._id,
      slug: item.slug,
      name: item.name,
      description: item.description,
      order: item.order,
      active: item.active,
      fields: item.fields,
      trashed: item.trashed,
      trashedAt: item.trashedAt,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    })
  }

  /** The state the group writes; id and stamps are not rewritten. */
  private toDocument(group: UserMetadataGroup): Document {
    const state = group.snapshot()
    return {
      slug: state.slug,
      name: state.name,
      description: state.description,
      order: state.order,
      active: state.active,
      fields: state.fields,
      trashed: state.trashed,
      trashedAt: state.trashedAt,
    }
  }
}
