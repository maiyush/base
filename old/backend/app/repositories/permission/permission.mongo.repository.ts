import type { Permission as PermissionRecord } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Permission } from '#domain/permission/permission.entity'
import { PERMISSION_MODEL } from '#models/permission'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import type { ScopedCollection } from '#repositories/shared/scoped-collection'

import { PermissionRepository } from './permission.repository'

/**
 * The `permissions` collection. Private to the repository: nothing outside
 * sees the collection (`backend-fastify.md` §4).
 */
class PermissionDocuments extends MongoDocuments<PermissionRecord> {
  constructor() {
    super(Database.systemDb, PERMISSION_MODEL)
  }
}

@Service()
export default class PermissionMongoRepository extends PermissionRepository {
  private readonly documents = new PermissionDocuments()

  private collection(): ScopedCollection {
    return this.documents.collection()
  }

  async syncCatalog(permissions: ReadonlyArray<Permission>): Promise<void> {
    if (permissions.length > 0)
      await this.collection().bulkWrite(
        permissions.map((permission) => {
          const state = permission.snapshot()
          return {
            updateOne: {
              filter: { slug: state.slug },
              update: {
                $set: {
                  slug: state.slug,
                  name: state.name,
                  description: state.description,
                },
                $setOnInsert: { trashed: false, trashedAt: null },
              },
              upsert: true,
            },
          }
        }),
      )

    // A document a migration wrote without `trashed` (migration 55 did) drops
    // out of every listing, which filter `trashed: false`. The seed runs on
    // every boot and repairs it.
    await this.collection().updateMany(
      { trashed: { $exists: false } },
      { $set: { trashed: false, trashedAt: null } },
    )
  }

  async listActive(): Promise<PermissionRecord[]> {
    const docs = await this.collection()
      .find({ trashed: false }, { sort: { name: 'asc' } })
      .toArray()
    return this.documents.entities(docs)
  }

  async activeIdsAmong(ids: ReadonlyArray<string>): Promise<Set<string>> {
    const unique = [...new Set(ids)]
    if (unique.length === 0) return new Set()
    const docs = await this.collection()
      .find(
        { _id: { $in: unique }, trashed: false },
        { projection: { _id: 1 } },
      )
      .toArray()
    return new Set(docs.map((doc) => doc._id.toString()))
  }

  async slugsOfActive(ids: ReadonlyArray<string>): Promise<string[]> {
    if (ids.length === 0) return []
    const docs = await this.collection()
      .find({ _id: { $in: [...ids] }, trashed: false })
      .toArray()
    return this.documents.entities(docs).map((permission) => permission.slug)
  }

  async activeIdsBySlug(): Promise<Map<string, string>> {
    const docs = await this.collection().find({ trashed: false }).toArray()
    const ids = new Map<string, string>()
    for (const permission of this.documents.entities(docs))
      ids.set(permission.slug, permission._id)
    return ids
  }
}
