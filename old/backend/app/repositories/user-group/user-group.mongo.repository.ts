import { SearchPattern } from '@lowcodejs/shared'
import { ROLE } from '@lowcodejs/shared'
import type { Group, QueryFilter } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { ObjectId, type Document, type WithId } from 'mongodb'

import { TenantScope } from '#core/tenant-scope'
import type { UserGroupHierarchy } from '#domain/user-group/user-group.entity'
import { UserGroup } from '#domain/user-group/user-group.entity'
import { PERMISSION_MODEL } from '#models/permission'
import { USER_GROUP_MODEL } from '#models/user-group'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { ObjectIds } from '#repositories/shared/object-id'
import { RefLoader } from '#repositories/shared/ref-loader'
import { ReferenceFilter } from '#repositories/shared/reference-filter'
import { ScopedCollection } from '#repositories/shared/scoped-collection'
import {
  TEXT_SORT_COLLATION,
  TextCollation,
} from '#repositories/shared/text-collation'

import type {
  SystemGroupAlignment,
  SystemGroupDefaults,
  SystemGroupGrant,
  UserGroupListCriteria,
  UserGroupPageCriteria,
} from './user-group.repository'
import { UserGroupRepository } from './user-group.repository'

/**
 * The `user-groups` collection of the current plane, with the permissions
 * loaded the way every response brings them. Private to the repository:
 * nothing outside sees the collection (`backend-fastify.md` §4).
 */
class UserGroupDocuments extends MongoDocuments<Group> {
  constructor() {
    super(Database.systemDb, USER_GROUP_MODEL)
  }

  override async hydrate(docs: WithId<Document>[]): Promise<void> {
    const permissions = new ScopedCollection(
      Database.systemDb,
      PERMISSION_MODEL,
    )
    await RefLoader.loadRefs(docs, 'permissions', permissions)
  }
}

@Service()
export default class UserGroupMongoRepository extends UserGroupRepository {
  private readonly documents = new UserGroupDocuments()

  private collection(): ScopedCollection {
    return this.documents.collection()
  }

  nextId(): string {
    return new ObjectId().toHexString()
  }

  async findActiveById(id: string): Promise<UserGroup | null> {
    return this.one({ _id: id, trashed: false })
  }

  async findTrashedById(id: string): Promise<UserGroup | null> {
    return this.one({ _id: id, trashed: true })
  }

  async findActiveByIds(ids: ReadonlyArray<string>): Promise<UserGroup[]> {
    return this.many({ _id: { $in: [...ids] }, trashed: false })
  }

  async findTrashedByIds(ids: ReadonlyArray<string>): Promise<UserGroup[]> {
    return this.many({ _id: { $in: [...ids] }, trashed: true })
  }

  async listTrashed(): Promise<UserGroup[]> {
    return this.many({ trashed: true })
  }

  async findActiveBySlugs(slugs: ReadonlyArray<string>): Promise<UserGroup[]> {
    return this.many({ slug: { $in: [...slugs] }, trashed: false })
  }

  async hierarchyOfActive(): Promise<UserGroupHierarchy> {
    const docs = await this.collection()
      .find({ trashed: false }, { projection: { encompasses: 1 } })
      .toArray()
    const hierarchy = new Map<string, string[]>()
    for (const doc of docs)
      hierarchy.set(doc._id.toString(), this.idsOf(doc.encompasses))
    return hierarchy
  }

  async slugInUse(slug: string): Promise<boolean> {
    // No `trashed` filter: restoring a group from the trash would leave two
    // with the same slug.
    return Boolean(await this.collection().findOne({ slug }))
  }

  async activeSlugTaken(slug: string): Promise<boolean> {
    const active = await this.collection().countDocuments({
      slug,
      trashed: false,
    })
    return active > 0
  }

  async slugsOfActive(ids: ReadonlyArray<string>): Promise<string[]> {
    if (ids.length === 0) return []
    const docs = await this.collection()
      .find({ _id: { $in: [...ids] }, trashed: false })
      .toArray()
    return this.documents.entities(docs).map((group) => group.slug)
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

  async findActiveIdBySlug(slug: string): Promise<string | null> {
    return this.idOf(
      await this.collection().findOne(
        { slug, trashed: false },
        { projection: { _id: 1 } },
      ),
    )
  }

  async findIdBySlug(slug: string): Promise<string | null> {
    return this.idOf(
      await this.collection().findOne({ slug }, { projection: { _id: 1 } }),
    )
  }

  async existsActive(id: string): Promise<boolean> {
    try {
      const group = await this.collection().findOne({ _id: id, trashed: false })
      return Boolean(group)
    } catch {
      // An id that does not cast to an ObjectId: no group has that value.
      return false
    }
  }

  async create(group: UserGroup): Promise<void> {
    await this.collection().insertOne({
      _id: ObjectIds.toObjectId(group.id),
      slug: group.slug,
      ...this.toDocument(group),
    })
  }

  async save(group: UserGroup): Promise<void> {
    await this.collection().updateOne(
      { _id: group.id },
      { $set: this.toDocument(group) },
    )
  }

  async trash(ids: ReadonlyArray<string>, at: Date): Promise<number> {
    if (ids.length === 0) return 0
    const result = await this.collection().updateMany(
      { _id: { $in: [...ids] }, trashed: false },
      { $set: { trashed: true, trashedAt: at } },
    )
    return result.modifiedCount
  }

  async restore(ids: ReadonlyArray<string>): Promise<number> {
    if (ids.length === 0) return 0
    const result = await this.collection().updateMany(
      { _id: { $in: [...ids] }, trashed: true },
      { $set: { trashed: false, trashedAt: null } },
    )
    return result.modifiedCount
  }

  async delete(ids: ReadonlyArray<string>): Promise<number> {
    if (ids.length === 0) return 0
    const result = await this.collection().deleteMany({
      _id: { $in: [...ids] },
    })
    return result.deletedCount
  }

  async dropDanglingEncompasses(ids: ReadonlyArray<string>): Promise<void> {
    if (ids.length === 0) return

    const remaining = await this.collection()
      .find({ _id: { $in: [...ids] } }, { projection: { _id: 1 } })
      .toArray()
    const alive = new Set(remaining.map((doc) => doc._id.toString()))
    const gone = ids.filter((id) => !alive.has(id))

    if (gone.length > 0)
      await this.collection().updateMany(
        { encompasses: { $in: gone } },
        { $pull: { encompasses: { $in: gone } } },
      )
  }

  async detail(id: string): Promise<Group | null> {
    return this.documents.read({ _id: id })
  }

  async listMatching(criteria: UserGroupListCriteria): Promise<Group[]> {
    return this.documents.list(this.listFilter(criteria), {
      sort: { name: 'asc' },
      collation: TEXT_SORT_COLLATION,
    })
  }

  async pageMatching(criteria: UserGroupPageCriteria): Promise<Group[]> {
    return this.documents.list(this.listFilter(criteria), {
      sort: { ...criteria.sort },
      collation: TextCollation.textSortCollation(criteria.sort),
      skip: criteria.skip,
      limit: criteria.limit,
    })
  }

  async countMatching(criteria: UserGroupListCriteria): Promise<number> {
    return this.collection().countDocuments(this.listFilter(criteria))
  }

  async listActiveView(): Promise<Group[]> {
    return this.documents.list({ trashed: false }, { sort: { name: 'asc' } })
  }

  async findManyByIds(ids: ReadonlyArray<string>): Promise<Group[]> {
    return this.documents.findManyByIds([...ids])
  }

  async findActiveByReferences(
    references: ReadonlyArray<string>,
  ): Promise<Group[]> {
    const values = ReferenceFilter.distinctReferences(references)
    if (values.length === 0) return []

    // Scoped: only the groups of the current plane, the ones a USER_GROUP
    // field of the workspace points to.
    return this.documents.list(
      {
        trashed: false,
        $or: ReferenceFilter.referenceFilter(values, ['name', 'slug']),
      },
      { collation: TEXT_SORT_COLLATION },
    )
  }

  async listActiveInWorkspace(
    workspaceId: string,
    ids?: ReadonlyArray<string>,
  ): Promise<Group[]> {
    // No automatic filter **and an explicit `workspace`**: the target may be
    // another plane, and the filter would hide exactly what is asked for.
    const where: QueryFilter = { workspace: workspaceId, trashed: false }
    if (ids) where._id = { $in: [...ids] }
    const docs = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      this.collection()
        .find(where, { sort: { name: 'asc' }, collation: TEXT_SORT_COLLATION })
        .toArray(),
    )
    return this.documents.toEntities(docs)
  }

  async findActiveIdInWorkspace(
    workspaceId: string,
    slug: string,
  ): Promise<string | null> {
    const doc = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      this.collection().findOne(
        { workspace: workspaceId, slug, trashed: false },
        { projection: { _id: 1 } },
      ),
    )
    return this.idOf(doc)
  }

  async provisionSystemGroup(
    slug: string,
    defaults: SystemGroupDefaults,
  ): Promise<void> {
    await this.collection().updateOne(
      { slug },
      {
        // No `workspace` in the `$set`: the plane is in the context, and the
        // `ScopedCollection` stamps it on the document the upsert creates.
        // Writing the field by hand is what the collection refuses: in an
        // update it would move the document to another plane.
        $set: { slug, name: defaults.name, description: defaults.description },
        $setOnInsert: {
          permissions: [...defaults.permissions],
          grantedByDefault: [...defaults.permissions],
        },
      },
      { upsert: true },
    )
  }

  async systemGroupGrants(
    slugs: ReadonlyArray<string>,
  ): Promise<SystemGroupGrant[]> {
    const docs = await this.collection()
      .find({ slug: { $in: [...slugs] } }, { includeHidden: true })
      .toArray()

    return docs.map((doc) => {
      let grantedByDefault: Set<string> | null = null
      if (Array.isArray(doc.grantedByDefault))
        grantedByDefault = new Set(this.idsOf(doc.grantedByDefault))
      return {
        id: doc._id.toString(),
        slug: String(doc.slug),
        grantedByDefault,
      }
    })
  }

  async alignSystemGroup(
    slug: string,
    alignment: SystemGroupAlignment,
  ): Promise<void> {
    await this.collection().updateOne(
      { slug },
      {
        $set: { encompasses: [...alignment.encompasses] },
        $addToSet: {
          permissions: { $each: [...alignment.grant] },
          grantedByDefault: { $each: [...alignment.defaults] },
        },
      },
    )
  }

  async listBySlugs(slugs: ReadonlyArray<string>): Promise<Group[]> {
    return this.documents.list({ slug: { $in: [...slugs] } })
  }

  /** Without explicit `trashed`, the trash stays out. */
  private listFilter(criteria: UserGroupListCriteria): QueryFilter {
    const where: QueryFilter = { trashed: criteria.trashed }

    if (criteria.hideMaster) where.slug = { $ne: ROLE.MASTER }

    if (criteria.search) {
      const term = SearchPattern.normalize(criteria.search)
      where.$or = [
        { name: { $regex: term, $options: 'i' } },
        { description: { $regex: term, $options: 'i' } },
      ]
    }

    return where
  }

  private async one(filter: Document): Promise<UserGroup | null> {
    const doc = await this.collection().findOne(filter)
    if (!doc) return null
    return this.toEntity(doc)
  }

  private async many(filter: Document): Promise<UserGroup[]> {
    const docs = await this.collection().find(filter).toArray()
    return docs.map((doc) => this.toEntity(doc))
  }

  private idOf(doc: WithId<Document> | null): string | null {
    if (!doc) return null
    return doc._id.toString()
  }

  /** A stored list of references, as ids. */
  private idsOf(value: unknown): string[] {
    if (!Array.isArray(value)) return []
    return value.map((id: unknown) => String(id))
  }

  private toEntity(doc: WithId<Document>): UserGroup {
    const group = this.documents.entity(doc)
    return UserGroup.restore({
      id: group._id,
      name: group.name,
      slug: group.slug,
      description: group.description ?? null,
      // Straight from the stored document: the entity keeps the refs, the
      // response loads them.
      permissions: this.idsOf(doc.permissions),
      encompasses: this.idsOf(doc.encompasses),
      trashed: group.trashed,
      trashedAt: group.trashedAt,
      createdAt: group.createdAt,
      updatedAt: group.updatedAt,
    })
  }

  /** The state the group writes; id and slug are never rewritten. */
  private toDocument(group: UserGroup): Document {
    const state = group.snapshot()
    return {
      name: state.name,
      description: state.description,
      permissions: state.permissions,
      encompasses: state.encompasses,
      trashed: state.trashed,
      trashedAt: state.trashedAt,
    }
  }
}
