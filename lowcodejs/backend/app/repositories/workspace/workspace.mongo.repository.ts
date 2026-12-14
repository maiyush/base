import type { Workspace as WorkspaceRecord } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { ObjectId, type Document, type WithId } from 'mongodb'

import { ModelRegistry } from '#core/define-model'
import { Workspace } from '#domain/workspace/workspace.entity'
import { STORAGE_MODEL } from '#models/storage'
import { WORKSPACE_MODEL } from '#models/workspace'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { ObjectIds } from '#repositories/shared/object-id'
import { RefLoader } from '#repositories/shared/ref-loader'
import { ScopedCollection } from '#repositories/shared/scoped-collection'
import { TEXT_SORT_COLLATION } from '#repositories/shared/text-collation'

import type { WorkspaceOpening } from './workspace.repository'
import { WorkspaceRepository } from './workspace.repository'

/**
 * The `workspaces` collection, with the logo loaded the way every response
 * brings it. Private to the repository: nothing outside sees the collection
 * (`backend-fastify.md` §4).
 */
class WorkspaceDocuments extends MongoDocuments<WorkspaceRecord> {
  constructor() {
    super(Database.systemDb, WORKSPACE_MODEL)
  }

  /**
   * Storage is scoped, and the logo of a workspace lives in it: read without
   * the plane, the ref is the workspace's whatever the request's plane.
   */
  override async hydrate(docs: WithId<Document>[]): Promise<void> {
    const storage = new ScopedCollection(Database.systemDb, STORAGE_MODEL)
    await RefLoader.loadRefs(docs, 'logo', storage.unscoped())
  }
}

@Service()
export default class WorkspaceMongoRepository extends WorkspaceRepository {
  private readonly documents = new WorkspaceDocuments()

  private collection(): ScopedCollection {
    return this.documents.collection()
  }

  async open(opening: WorkspaceOpening): Promise<Workspace> {
    const workspace = Workspace.create({
      ...opening,
      id: new ObjectId().toHexString(),
    })
    const state = workspace.snapshot()
    await this.collection().insertOne({
      _id: ObjectIds.toObjectId(state.id),
      name: state.name,
      slug: state.slug,
      description: state.description,
      dataDatabase: state.dataDatabase,
      storagePrefix: state.storagePrefix,
      isDefault: state.isDefault,
      owner: state.owner,
    })
    const created = await this.one({ _id: state.id })
    if (!created) throw new Error('Workspace: insert sem leitura')
    return created
  }

  async findById(id: string): Promise<Workspace | null> {
    return this.one({ _id: id })
  }

  async findActiveById(id: string): Promise<Workspace | null> {
    return this.one({ _id: id, trashed: false })
  }

  async findTrashedById(id: string): Promise<Workspace | null> {
    return this.one({ _id: id, trashed: true })
  }

  async findBySlug(slug: string): Promise<Workspace | null> {
    return this.one({ slug })
  }

  async findDefault(): Promise<Workspace | null> {
    return this.one({ isDefault: true })
  }

  async findActiveDefault(): Promise<Workspace | null> {
    return this.one({ isDefault: true, trashed: false })
  }

  async listActive(): Promise<Workspace[]> {
    const docs = await this.collection().find({ trashed: false }).toArray()
    return docs.map((doc) => this.toEntity(doc))
  }

  async slugs(): Promise<string[]> {
    const docs = await this.collection()
      .find({}, { projection: { slug: 1 } })
      .toArray()
    return docs.map((doc) => String(doc.slug))
  }

  async save(workspace: Workspace): Promise<Workspace | null> {
    const written = await this.collection().findOneAndUpdate(
      { _id: workspace.id },
      { $set: this.toDocument(workspace) },
    )
    if (!written) return null
    return this.toEntity(written)
  }

  async delete(id: string): Promise<void> {
    await this.collection().deleteOne({ _id: id })
  }

  async purgeScopedData(id: string): Promise<void> {
    const byWorkspace = { workspace: { $in: [id, new ObjectId(id)] } }
    const system = Database.systemDb()
    for (const name of ModelRegistry.scopedCollections()) {
      await system.collection(name).deleteMany(byWorkspace)
    }
  }

  async detail(id: string): Promise<WorkspaceRecord | null> {
    return this.documents.read({ _id: id })
  }

  async activeDetail(id: string): Promise<WorkspaceRecord | null> {
    return this.documents.read({ _id: id, trashed: false })
  }

  async activeDetailBySlug(slug: string): Promise<WorkspaceRecord | null> {
    return this.documents.read({ slug, trashed: false })
  }

  async listByName(trashed: boolean): Promise<WorkspaceRecord[]> {
    return this.documents.list(
      { trashed },
      { sort: { name: 'asc' }, collation: TEXT_SORT_COLLATION },
    )
  }

  async listActiveByName(
    ids: ReadonlyArray<string>,
  ): Promise<WorkspaceRecord[]> {
    return this.documents.list(
      { _id: { $in: [...ids] }, trashed: false },
      { sort: { name: 'asc' }, collation: TEXT_SORT_COLLATION },
    )
  }

  private async one(filter: Document): Promise<Workspace | null> {
    const doc = await this.collection().findOne(filter)
    if (!doc) return null
    return this.toEntity(doc)
  }

  private toEntity(doc: WithId<Document>): Workspace {
    const item = this.documents.entity(doc)
    return Workspace.restore({
      id: item._id,
      name: item.name,
      slug: item.slug,
      description: item.description ?? null,
      dataDatabase: item.dataDatabase,
      storagePrefix: item.storagePrefix ?? '',
      isDefault: item.isDefault === true,
      owner: ObjectIds.idOfOrNull(doc.owner) ?? '',
      trashed: item.trashed === true,
      trashedAt: item.trashedAt ?? null,
      createdAt: item.createdAt ?? null,
      updatedAt: item.updatedAt ?? null,
    })
  }

  /**
   * What a write may change. The logo is not here: no workspace action edits
   * it, and writing a missing one would add `logo: null` to the response.
   */
  private toDocument(workspace: Workspace): Document {
    const state = workspace.snapshot()
    return {
      name: state.name,
      description: state.description,
      isDefault: state.isDefault,
      trashed: state.trashed,
      trashedAt: state.trashedAt,
    }
  }
}
