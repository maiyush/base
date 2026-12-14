import type {
  Extension as ExtensionRecord,
  QueryFilter,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { ObjectId, type Document } from 'mongodb'

import { Extension } from '#domain/extension/extension.entity'
import { EXTENSION_MODEL } from '#models/extension'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { ObjectIds } from '#repositories/shared/object-id'
import type { ScopedCollection } from '#repositories/shared/scoped-collection'

import type {
  ExtensionCatalogCriteria,
  ExtensionKey,
} from './extension.repository'
import { ExtensionRepository } from './extension.repository'

/**
 * The `extensions` collection (the installation's catalog, not scoped).
 * Private to the repository: nothing outside sees the collection
 * (`backend-fastify.md` §4).
 */
class ExtensionDocuments extends MongoDocuments<ExtensionRecord> {
  constructor() {
    super(Database.systemDb, EXTENSION_MODEL)
  }
}

/** The order of every catalog listing: as the screen shows it. */
const CATALOG_SORT = { pkg: 'asc', type: 'asc', name: 'asc' } as const

@Service()
export default class ExtensionMongoRepository extends ExtensionRepository {
  private readonly documents = new ExtensionDocuments()

  private collection(): ScopedCollection {
    return this.documents.collection()
  }

  nextId(): string {
    return new ObjectId().toHexString()
  }

  async findLiveById(id: string): Promise<Extension | null> {
    return this.one({ _id: id, trashed: false })
  }

  async findByKey(key: ExtensionKey): Promise<Extension | null> {
    return this.one({
      pkg: key.pkg,
      type: key.type,
      extensionId: key.extensionId,
    })
  }

  async findLiveByKey(key: ExtensionKey): Promise<ExtensionRecord | null> {
    return this.documents.read({
      pkg: key.pkg,
      type: key.type,
      extensionId: key.extensionId,
      trashed: false,
    })
  }

  async listCatalog(
    criteria: ExtensionCatalogCriteria,
  ): Promise<ExtensionRecord[]> {
    const filter: QueryFilter = {}
    if (criteria.availableOnly) filter.available = true
    if (criteria.liveOnly) filter.trashed = false

    const docs = await this.collection()
      .find(filter, { sort: CATALOG_SORT })
      .toArray()
    return this.documents.entities(docs)
  }

  async create(extension: Extension): Promise<void> {
    const state = extension.snapshot()
    await this.collection().insertOne({
      _id: ObjectIds.toObjectId(state.id),
      pkg: state.pkg,
      type: state.type,
      extensionId: state.extensionId,
      ...this.manifestOf(extension),
      enabled: state.enabled,
      available: state.available,
      tableScope: state.tableScope,
      tableSettings: state.tableSettings,
    })
  }

  async save(extension: Extension): Promise<void> {
    await this.collection().updateOne(
      { _id: extension.id },
      {
        $set: {
          ...this.manifestOf(extension),
          available: extension.available,
        },
      },
    )
  }

  async markUnavailableExcept(
    present: ReadonlyArray<ExtensionKey>,
  ): Promise<number> {
    const where: QueryFilter = { available: true }
    if (present.length > 0) {
      where.$nor = present.map(({ pkg, type, extensionId }) => ({
        pkg,
        type,
        extensionId,
      }))
    }

    const result = await this.collection().updateMany(where, {
      $set: { available: false },
    })
    return result.modifiedCount
  }

  private async one(filter: Document): Promise<Extension | null> {
    const doc = await this.collection().findOne(filter)
    if (!doc) return null
    return this.toEntity(this.documents.entity(doc))
  }

  private toEntity(stored: ExtensionRecord): Extension {
    const { _id: id, ...rest } = stored
    return Extension.restore({ ...rest, id })
  }

  /** The fields the manifest on disk decides, besides the key. */
  private manifestOf(extension: Extension): Document {
    const state = extension.snapshot()
    return {
      name: state.name,
      description: state.description,
      version: state.version,
      author: state.author,
      icon: state.icon,
      image: state.image,
      slots: state.slots,
      route: state.route,
      configRoute: state.configRoute,
      submenu: state.submenu,
      manifestSnapshot: state.manifestSnapshot,
      requires: state.requires,
      permissions: state.permissions,
    }
  }
}
