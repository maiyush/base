import { SearchPattern } from '@lowcodejs/shared'
import { USER_STATUS } from '@lowcodejs/shared'
import type { User as UserRecord, QueryFilter } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { ObjectId, type Document, type WithId } from 'mongodb'

import { User, type UserStatus } from '#domain/user/user.entity'
import { PERMISSION_MODEL } from '#models/permission'
import { USER_MODEL } from '#models/user'
import { USER_GROUP_MODEL } from '#models/user-group'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { ObjectIds } from '#repositories/shared/object-id'
import { OwnerOrder } from '#repositories/shared/owner-order'
import { RefLoader } from '#repositories/shared/ref-loader'
import { ReferenceFilter } from '#repositories/shared/reference-filter'
import { ScopedCollection } from '#repositories/shared/scoped-collection'
import {
  TEXT_SORT_COLLATION,
  TextCollation,
} from '#repositories/shared/text-collation'

import type {
  UserListCriteria,
  UserLookupCriteria,
  UserLookupPageCriteria,
  UserPageCriteria,
  UserProvision,
  UserRecent,
} from './user.repository'
import { UserRepository } from './user.repository'

/**
 * The `users` collection, with `group` and `groups` loaded (and the
 * permissions of each) the way every response brings them. The ref crosses
 * planes: the account is the installation's and its group may be a
 * workspace's, so the groups are read `unscoped()`; without it the ref was
 * dropped quietly and the closure of capabilities came back empty. Private to
 * the repository: nothing outside sees the collection (`backend-fastify.md` §4).
 */
class UserDocuments extends MongoDocuments<UserRecord> {
  constructor() {
    super(Database.systemDb, USER_MODEL)
  }

  groupCollection(): ScopedCollection<Document> {
    return new ScopedCollection(Database.systemDb, USER_GROUP_MODEL).unscoped()
  }

  override async hydrate(docs: WithId<Document>[]): Promise<void> {
    const groups = this.groupCollection()
    const permissions = new ScopedCollection(
      Database.systemDb,
      PERMISSION_MODEL,
    )

    // Sequentially, not `Promise.all`: inside a transaction the session does not
    // accept parallel operations (_doc-lib/mongodb.md#crud/transactions).
    await RefLoader.loadRefs(docs, 'group', groups)
    await RefLoader.loadRefs(docs, 'groups', groups)
    // The nested path: the permissions of each group already loaded.
    await RefLoader.loadRefs(docs, 'group.permissions', permissions)
    await RefLoader.loadRefs(docs, 'groups.permissions', permissions)
  }
}

@Service()
export default class UserMongoRepository extends UserRepository {
  private readonly documents = new UserDocuments()

  private collection(): ScopedCollection {
    return this.documents.collection()
  }

  nextId(): string {
    return new ObjectId().toHexString()
  }

  async findActiveById(id: string): Promise<User | null> {
    return this.one({ _id: id, trashed: false })
  }

  async findTrashedById(id: string): Promise<User | null> {
    return this.one({ _id: id, trashed: true })
  }

  async findActiveByEmail(email: string): Promise<User | null> {
    return this.one({ email, trashed: false })
  }

  async emailTaken(
    email: string,
    exceptId?: string,
  ): Promise<'active' | 'trashed' | null> {
    const where: QueryFilter = { email }
    if (exceptId) where._id = { $ne: exceptId }

    const user = await this.collection().findOne(where)
    if (!user) return null
    if (user.trashed) return 'trashed'
    return 'active'
  }

  async activeEmailTaken(email: string): Promise<boolean> {
    const count = await this.collection().countDocuments(
      { email, trashed: false },
      { limit: 1 },
    )
    return count > 0
  }

  async existsActiveByIdOrEmail(idOrEmail: string): Promise<boolean> {
    try {
      const byId = await this.collection().findOne({
        _id: idOrEmail,
        trashed: false,
      })
      if (byId) return true
    } catch {
      // An id the driver cannot cast (an e-mail came): falls to the e-mail.
    }

    return this.activeEmailTaken(idOrEmail)
  }

  async existsInGroup(groupId: string): Promise<boolean> {
    const count = await this.collection().countDocuments(
      { trashed: false, $or: [{ group: groupId }, { groups: groupId }] },
      { limit: 1 },
    )
    return count > 0
  }

  async existsWithMainGroup(groupId: string): Promise<boolean> {
    const count = await this.collection().countDocuments(
      { group: groupId, trashed: false },
      { limit: 1 },
    )
    return count > 0
  }

  async firstIdWithMainGroup(groupId: string): Promise<string | null> {
    const doc = await this.collection().findOne(
      { group: groupId, trashed: false },
      { sort: { createdAt: 'asc' }, projection: { _id: 1 } },
    )
    return ObjectIds.idOfOrNull(doc?._id)
  }

  async findActiveIdByEmail(email: string): Promise<string | null> {
    const doc = await this.collection().findOne(
      { email, trashed: false },
      { projection: { _id: 1 } },
    )
    return ObjectIds.idOfOrNull(doc?._id)
  }

  async findActiveIdInGroup(groupId: string): Promise<string | null> {
    const doc = await this.collection().findOne(
      { trashed: false, $or: [{ group: groupId }, { groups: groupId }] },
      { projection: { _id: 1 } },
    )
    return ObjectIds.idOfOrNull(doc?._id)
  }

  async existingIdsAmong(ids: ReadonlyArray<string>): Promise<Set<string>> {
    if (ids.length === 0) return new Set()
    const docs = await this.collection()
      .find({ _id: { $in: [...ids] } }, { projection: { _id: 1 } })
      .toArray()
    return new Set(docs.map((doc) => doc._id.toString()))
  }

  async create(user: User): Promise<void> {
    await this.collection().insertOne({
      _id: user.id,
      ...this.toDocument(user),
    })
  }

  async save(user: User): Promise<User | null> {
    const result = await this.collection().updateOne(
      { _id: user.id },
      { $set: this.toDocument(user) },
    )
    if (result.matchedCount === 0) return null
    return user
  }

  async deleteById(id: string): Promise<boolean> {
    const result = await this.collection().deleteOne({ _id: id })
    return result.deletedCount > 0
  }

  async endSessions(id: string): Promise<void> {
    await this.collection().updateOne(
      { _id: id },
      { $inc: { sessionVersion: 1 } },
    )
  }

  async trash(ids: ReadonlyArray<string>, at: Date): Promise<number> {
    if (ids.length === 0) return 0
    const result = await this.collection().updateMany(
      { _id: { $in: [...ids] }, trashed: false },
      { $set: { trashed: true, trashedAt: at }, $inc: { sessionVersion: 1 } },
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
      trashed: true,
    })
    return result.deletedCount
  }

  async changeStatus(
    ids: ReadonlyArray<string>,
    status: UserStatus,
    endSessions: boolean,
  ): Promise<number> {
    if (ids.length === 0) return 0
    const update: Document = { $set: { status } }
    if (endSessions) update.$inc = { sessionVersion: 1 }
    const result = await this.collection().updateMany(
      { _id: { $in: [...ids] }, trashed: false },
      update,
    )
    return result.modifiedCount
  }

  async provision(accounts: ReadonlyArray<UserProvision>): Promise<void> {
    if (accounts.length === 0) return
    await this.collection().bulkWrite(
      accounts.map((account) => ({
        updateOne: {
          filter: { email: account.email },
          update: {
            $set: {
              name: account.name,
              email: account.email,
              password: account.password,
              status: account.status,
              group: account.group,
              trashed: false,
              trashedAt: null,
            },
          },
          upsert: true,
        },
      })),
    )
  }

  async findActiveView(id: string): Promise<UserRecord | null> {
    return this.documents.read({ _id: id, trashed: false })
  }

  async detail(id: string): Promise<UserRecord | null> {
    return this.documents.read({ _id: id })
  }

  async listActiveViews(ids: ReadonlyArray<string>): Promise<UserRecord[]> {
    return this.documents.list({ _id: { $in: [...ids] }, trashed: false })
  }

  async listEnabledViews(ids: ReadonlyArray<string>): Promise<UserRecord[]> {
    return this.documents.list({
      _id: { $in: [...ids] },
      trashed: false,
      status: USER_STATUS.ACTIVE,
    })
  }

  async listTrashedViews(
    ids: ReadonlyArray<string> | null,
  ): Promise<UserRecord[]> {
    const where: QueryFilter = { trashed: true }
    if (ids) where._id = { $in: [...ids] }
    return this.documents.list(where)
  }

  async trashedIds(): Promise<string[]> {
    const docs = await this.collection()
      .find({ trashed: true }, { projection: { _id: 1 } })
      .toArray()
    return docs.map((doc) => doc._id.toString())
  }

  async findActiveByReferences(
    references: ReadonlyArray<string>,
    within: ReadonlyArray<string> | null,
  ): Promise<UserRecord[]> {
    const values = ReferenceFilter.distinctReferences(references)
    if (values.length === 0) return []
    if (within && within.length === 0) return []

    // E-mail in lower case; the rest (name, `_id`) as it came.
    const or: Array<Record<string, unknown>> = [
      { email: { $in: values.map((value) => value.toLowerCase()) } },
      ...ReferenceFilter.referenceFilter(values, ['name']),
    ]

    const where: Document = { trashed: false, $or: or }
    if (within) where._id = { $in: [...within] }

    // The case-insensitive collation makes `name: { $in }` match "fulano"
    // with "Fulano".
    return this.documents.list(where, { collation: TEXT_SORT_COLLATION })
  }

  async pageMatching(criteria: UserPageCriteria): Promise<UserRecord[]> {
    const where = this.listFilter(criteria)
    const groupDirection = criteria.sort['group.name']

    if (!groupDirection) {
      let order: Record<string, 'asc' | 'desc'> = { name: 'asc' }
      if (Object.keys(criteria.sort).length > 0) order = { ...criteria.sort }

      return this.documents.list(where, {
        sort: order,
        collation: TextCollation.textSortCollation(order),
        skip: criteria.skip,
        limit: criteria.limit,
      })
    }

    // The group ref crosses planes (the account is the installation's, its
    // group may be a workspace's): the group collection is unscoped on
    // purpose, and only `name` is read from it.
    const docs = await OwnerOrder.findPageOrderedByRef(
      this.collection(),
      this.documents.groupCollection(),
      {
        where,
        field: 'group',
        direction: groupDirection,
        skip: criteria.skip,
        limit: criteria.limit,
      },
    )
    return this.documents.toEntities(docs)
  }

  async countMatching(criteria: UserListCriteria): Promise<number> {
    return this.collection().countDocuments(this.listFilter(criteria))
  }

  async pageLookup(criteria: UserLookupPageCriteria): Promise<UserRecord[]> {
    return this.documents.list(this.lookupFilter(criteria), {
      sort: { name: 'asc' },
      collation: TEXT_SORT_COLLATION,
      skip: criteria.skip,
      limit: criteria.limit,
    })
  }

  async countLookup(criteria: UserLookupCriteria): Promise<number> {
    return this.collection().countDocuments(this.lookupFilter(criteria))
  }

  async recentMatching(
    criteria: UserListCriteria,
    limit: number,
  ): Promise<UserRecent[]> {
    const docs = await this.collection()
      .find(this.listFilter(criteria), {
        sort: { createdAt: -1 },
        limit,
        projection: { name: 1, createdAt: 1 },
      })
      .toArray()
    return docs.flatMap((doc) => {
      const createdAt: unknown = doc.createdAt
      if (!(createdAt instanceof Date)) return []
      return [{ _id: doc._id.toString(), name: String(doc.name), createdAt }]
    })
  }

  private listFilter(criteria: UserListCriteria): QueryFilter {
    const where: QueryFilter = { trashed: criteria.trashed }

    if (criteria.memberIds) where._id = { $in: [...criteria.memberIds] }

    if (criteria.status) where.status = criteria.status
    if (criteria.search) {
      const term = SearchPattern.normalize(criteria.search)
      where.$or = [
        { name: { $regex: term, $options: 'i' } },
        { email: { $regex: term, $options: 'i' } },
      ]
    }

    return where
  }

  private lookupFilter(criteria: UserLookupCriteria): QueryFilter {
    const where: QueryFilter = {
      _id: { $in: [...criteria.memberIds] },
      trashed: false,
      status: USER_STATUS.ACTIVE,
    }
    if (criteria.search) {
      const term = SearchPattern.normalize(criteria.search)
      where.name = { $regex: term, $options: 'i' }
    }
    return where
  }

  /** The entity reads the hash: only the entity carries it. */
  private async one(filter: Document): Promise<User | null> {
    const doc = await this.collection().findOne(filter, { includeHidden: true })
    if (!doc) return null
    return this.toEntity(doc)
  }

  private toEntity(doc: WithId<Document>): User {
    const item = this.documents.entityWithHidden(doc)
    // The raw document: `group` and `groups` are the ids, not loaded.
    const stored: unknown = doc.groups
    let groups: unknown[] = []
    if (Array.isArray(stored)) groups = stored
    return User.restore({
      id: item._id,
      name: item.name,
      email: item.email,
      pendingEmail: item.pendingEmail ?? null,
      password: item.password ?? '',
      status: item.status,
      group: ObjectIds.idOfOrNull(doc.group),
      groups: groups.flatMap((group) => {
        const id = ObjectIds.idOfOrNull(group)
        if (!id) return []
        return [id]
      }),
      notificationsEnabled: item.notificationsEnabled,
      sessionVersion: item.sessionVersion ?? 0,
      locale: item.locale,
      metadata: item.metadata ?? {},
      trashed: item.trashed === true,
      trashedAt: item.trashedAt ?? null,
      createdAt: item.createdAt ?? null,
      updatedAt: item.updatedAt ?? null,
    })
  }

  /**
   * The state the account writes. `group` only when there is one: writing a
   * missing one would add `group: null` to the response.
   */
  private toDocument(user: User): Document {
    const state = user.snapshot()
    const doc: Document = {
      name: state.name,
      email: state.email,
      pendingEmail: state.pendingEmail,
      password: state.password,
      status: state.status,
      groups: state.groups,
      notificationsEnabled: state.notificationsEnabled,
      sessionVersion: state.sessionVersion,
      locale: state.locale,
      metadata: state.metadata,
      trashed: state.trashed,
      trashedAt: state.trashedAt,
    }
    if (state.group !== null) doc.group = state.group
    return doc
  }
}
