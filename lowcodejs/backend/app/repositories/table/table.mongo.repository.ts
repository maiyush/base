import { GoogleDriveMappingDefaults, OBJECT_ID_REGEX } from '@lowcodejs/shared'
import { SearchPattern } from '@lowcodejs/shared'
import { type TABLE_TYPE } from '@lowcodejs/shared'
import type {
  GroupConfiguration,
  Table as TableRecord,
  TableMethod,
  QueryFilter,
  TableModelPayload,
  ValueOf,
  Workspace,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { ObjectId, type Document, type WithId } from 'mongodb'

import { PgIdentifier } from '#core/pg-identifier'
import { WRITE_REFUSAL, WriteRefusalError } from '#core/write-refusal'
import { Table } from '#domain/table/table.entity'
import type { TableGroup } from '#domain/table/table.entity'
import type {
  TableFieldAttachment,
  TableFieldLayout,
  TableFieldOrderKey,
} from '#domain/table/table.entity'
import { FIELD_MODEL } from '#models/field'
import { STORAGE_MODEL } from '#models/storage'
import { TABLE_MODEL } from '#models/table'
import { USER_MODEL } from '#models/user'
import { WORKSPACE_MODEL } from '#models/workspace'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { ObjectIds } from '#repositories/shared/object-id'
import { OwnerOrder } from '#repositories/shared/owner-order'
import { USER_REF_PROJECTION, RefLoader } from '#repositories/shared/ref-loader'
import { ReferenceFilter } from '#repositories/shared/reference-filter'
import { ScopedCollection } from '#repositories/shared/scoped-collection'
import { TextCollation } from '#repositories/shared/text-collation'

import type { TableListCriteria, TablePageCriteria } from './table.repository'
import { TableRepository } from './table.repository'

const FIELD_ORDER_KEYS: ReadonlyArray<TableFieldOrderKey> = [
  'fieldOrderList',
  'fieldOrderForm',
  'fieldOrderFilter',
  'fieldOrderDetail',
]

/**
 * The `tables` collection of the current workspace. A table without its
 * fields resolved serves nothing: `_schema`, field permission, filter and
 * form read `fields[]` as documents, never as ids, and so do the fields of
 * each group. `owner` comes out as `UserRef`: without the projection the
 * whole user came, password hash included. Private to the repository:
 * nothing outside sees the collection (`backend-fastify.md` §4).
 */
/** The workspaces, only to know who shares the data database. */
class WorkspaceDocuments extends MongoDocuments<Workspace> {
  constructor() {
    super(Database.systemDb, WORKSPACE_MODEL)
  }
}

class TableDocuments extends MongoDocuments<TableRecord> {
  constructor() {
    super(Database.systemDb, TABLE_MODEL)
  }

  override async hydrate(docs: WithId<Document>[]): Promise<void> {
    const fields = new ScopedCollection(Database.systemDb, FIELD_MODEL)
    const storage = new ScopedCollection(Database.systemDb, STORAGE_MODEL)
    const users = new ScopedCollection(Database.systemDb, USER_MODEL)

    // Sequentially, not `Promise.all`: inside a transaction the session does not
    // accept parallel operations (_doc-lib/mongodb.md#crud/transactions).
    await RefLoader.loadRefs(docs, 'logo', storage)
    await RefLoader.loadRefs(docs, 'fields', fields)
    await RefLoader.loadRefs(docs, 'groups.fields', fields)
    await RefLoader.loadRefs(
      docs,
      'owner',
      users.unscoped(),
      USER_REF_PROJECTION,
    )

    // A table written before the Drive integration has no `googleDriveFields`, and the
    // model default only applies on insert: fill it here so every reader of the detail
    // (`GET /tables/:slug`, the row use-cases) gets the full mapping.
    for (const doc of docs) {
      const saved: unknown = doc.googleDriveFields
      if (saved === undefined || saved === null)
        doc.googleDriveFields = GoogleDriveMappingDefaults.of()
    }
  }
}

@Service()
export default class TableMongoRepository extends TableRepository {
  private readonly documents = new TableDocuments()

  private collection(): ScopedCollection {
    return this.documents.collection()
  }

  nextId(): string {
    return new ObjectId().toHexString()
  }

  // ── Registry (entity) ─────────────────────────────────────

  async findBySlug(slug: string): Promise<Table | null> {
    return this.one({ slug })
  }

  async findActiveBySlug(slug: string): Promise<Table | null> {
    return this.one({ slug, trashed: false })
  }

  async findTrashedBySlug(slug: string): Promise<Table | null> {
    return this.one({ slug, trashed: true })
  }

  async findActiveByIds(ids: ReadonlyArray<string>): Promise<Table[]> {
    return this.many({ _id: { $in: [...ids] }, trashed: false })
  }

  async findTrashedByIds(ids: ReadonlyArray<string>): Promise<Table[]> {
    return this.many({ _id: { $in: [...ids] }, trashed: true })
  }

  async slugInUse(slug: string): Promise<boolean> {
    const found = await this.sameData().findOne({
      slug,
      ...(await this.planes()),
    })
    return found !== null
  }

  async activeSlugTaken(slug: string): Promise<boolean> {
    const found = await this.sameData().findOne({
      slug,
      trashed: false,
      ...(await this.planes()),
    })
    return found !== null
  }

  async slugsStartingWith(prefix: string): Promise<string[]> {
    // The escape keeps the prefix a literal whatever produced it.
    const docs = await this.sameData()
      .find({
        slug: new RegExp('^'.concat(SearchPattern.escape(prefix))),
        ...(await this.planes()),
      })
      .toArray()
    return docs
      .map((doc): unknown => doc.slug)
      .filter((slug) => typeof slug === 'string')
  }

  async physicalNameTaken(slug: string, exceptId?: string): Promise<boolean> {
    const physical = PgIdentifier.fit(slug)
    if (physical === slug) return false

    // Every slug that can share the identifier shares its kept prefix.
    const prefix = physical
      .slice(0, physical.lastIndexOf('_'))
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const candidates = await this.sameData()
      .find(
        { slug: { $regex: `^${prefix}` }, ...(await this.planes()) },
        { projection: { _id: 1, slug: 1 } },
      )
      .toArray()

    return candidates.some(
      (table) =>
        String(table._id) !== exceptId &&
        table.slug !== slug &&
        typeof table.slug === 'string' &&
        Buffer.byteLength(table.slug) > PgIdentifier.MAX &&
        PgIdentifier.fit(table.slug) === physical,
    )
  }

  /**
   * The collection without the plane filter: the slug checks filter by
   * `planes()` instead. The slug names the data collection, and the
   * installation plane and the default workspace write to the same data
   * database (the default workspace *is* the installation, migration 36):
   * checked only in the current plane, a table created in one took the slug
   * of the other and both read the same rows.
   */
  private sameData(): ScopedCollection {
    return this.collection().unscoped()
  }

  /**
   * Every plane that writes to the current data database, as a filter: the
   * installation (`workspace: null`) and the workspaces whose data database
   * it is. An `$or`, and not one `$in`: the cast of an `objectId` field does
   * not take a `null` inside the list.
   */
  private async planes(): Promise<Document> {
    const database = Database.dataDb().databaseName
    const sharing = await new WorkspaceDocuments()
      .collection()
      .find({ dataDatabase: database }, { projection: { _id: 1 } })
      .toArray()
    const planes: Document[] = [
      { workspace: { $in: sharing.map((workspace) => String(workspace._id)) } },
    ]
    if (database === Database.requireDatabase().dataName)
      planes.push({ workspace: null })
    return { $or: planes }
  }

  async open(opening: TableModelPayload): Promise<TableRecord> {
    if (await this.physicalNameTaken(opening.slug))
      throw new WriteRefusalError({ kind: WRITE_REFUSAL.UNIQUE_VIOLATION })
    return this.documents.create(opening)
  }

  async save(table: Table): Promise<TableRecord | null> {
    const doc = await this.collection().findOneAndUpdate(
      { _id: table.id },
      { $set: this.toDocument(table) },
      { returnDocument: 'after' },
    )
    return this.documents.toEntityOrNull(doc)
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

  async delete(id: string): Promise<void> {
    await this.collection().deleteOne({ _id: id })
  }

  // ── Fields, schema and groups ─────────────────────────────

  async attachField(
    tableId: string,
    attachment: TableFieldAttachment,
  ): Promise<TableRecord | null> {
    const set: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(attachment.schema))
      set[`_schema.${key}`] = value
    if (attachment.groups) set.groups = attachment.groups

    // At the end (`$addToSet`) by default; at the given position (`$push`
    // with `$position`) otherwise. Both only add the id: neither rewrites
    // somebody else's array.
    const append: Record<string, unknown> = { fields: attachment.fieldId }
    const push: Record<string, unknown> = {}
    for (const key of FIELD_ORDER_KEYS) {
      if (!attachment.positions) {
        append[key] = attachment.fieldId
        continue
      }
      push[key] = {
        $each: [attachment.fieldId],
        $position: attachment.positions[key],
      }
    }

    const doc = await this.collection().findOneAndUpdate(
      { _id: tableId },
      {
        ...(Object.keys(set).length > 0 && { $set: set }),
        $addToSet: append,
        ...(Object.keys(push).length > 0 && { $push: push }),
      },
      { returnDocument: 'after' },
    )
    return this.documents.toEntityOrNull(doc)
  }

  async detachField(
    tableId: string,
    field: { readonly id: string; readonly slug: string },
  ): Promise<TableRecord | null> {
    // `$pull`/`$unset` by id and slug, and not the arrays rewritten from the
    // caller's copy: see `attachField`.
    const doc = await this.collection().findOneAndUpdate(
      { _id: tableId },
      {
        $pull: {
          fields: field.id,
          fieldOrderList: field.id,
          fieldOrderForm: field.id,
          fieldOrderFilter: field.id,
          fieldOrderDetail: field.id,
        },
        $unset: { [`_schema.${field.slug}`]: '' },
      },
      { returnDocument: 'after' },
    )
    return this.documents.toEntityOrNull(doc)
  }

  async writeFieldLayout(
    tableId: string,
    layout: TableFieldLayout,
  ): Promise<TableRecord | null> {
    const set: Record<string, unknown> = {}
    if (layout.schema !== undefined) set._schema = layout.schema
    if (layout.fields !== undefined) set.fields = [...layout.fields]
    if (layout.groups !== undefined) set.groups = [...layout.groups]
    for (const key of FIELD_ORDER_KEYS) {
      const order = layout[key]
      if (order !== undefined) set[key] = [...order]
    }
    if (layout.owner !== undefined) set.owner = layout.owner

    const doc = await this.collection().findOneAndUpdate(
      { _id: tableId },
      { $set: set },
      { returnDocument: 'after' },
    )
    return this.documents.toEntityOrNull(doc)
  }

  async writeMethodCode(
    tableId: string,
    method: keyof TableMethod,
    code: string | null,
  ): Promise<TableRecord | null> {
    const doc = await this.collection().findOneAndUpdate(
      { _id: tableId },
      { $set: { [`methods.${method}.code`]: code } },
      { returnDocument: 'after' },
    )
    return this.documents.toEntityOrNull(doc)
  }

  // ── Reads ─────────────────────────────────────────────────

  async detail(id: string): Promise<TableRecord | null> {
    return this.documents.read({ _id: id })
  }

  async activeDetail(id: string): Promise<TableRecord | null> {
    return this.documents.read({ _id: id, trashed: false })
  }

  async detailBySlug(slug: string): Promise<TableRecord | null> {
    return this.documents.read({ slug })
  }

  async activeDetailBySlug(slug: string): Promise<TableRecord | null> {
    return this.documents.read({ slug, trashed: false })
  }

  async trashedDetailBySlug(slug: string): Promise<TableRecord | null> {
    return this.documents.read({ slug, trashed: true })
  }

  async slugOf(id: string): Promise<string | null> {
    const doc = await this.collection().findOne({ _id: id })
    if (!doc) return null
    const slug: unknown = doc.slug
    if (typeof slug === 'string') return slug
    return null
  }

  async listActive(): Promise<TableRecord[]> {
    return this.documents.list({ trashed: false })
  }

  async listActiveNewestFirst(): Promise<TableRecord[]> {
    return this.documents.list(
      { trashed: false },
      { sort: { createdAt: 'desc' } },
    )
  }

  async listOfType(
    type: ValueOf<typeof TABLE_TYPE>,
    trashed: boolean,
  ): Promise<TableRecord[]> {
    return this.documents.list({ trashed, type })
  }

  async listTrashedNewestFirst(
    type: ValueOf<typeof TABLE_TYPE>,
  ): Promise<TableRecord[]> {
    return this.documents.list(
      { trashed: true, type },
      { sort: { createdAt: 'desc' } },
    )
  }

  async listActiveHoldingFields(
    fieldIds: ReadonlyArray<string>,
  ): Promise<TableRecord[]> {
    return this.documents.list({
      fields: { $in: [...fieldIds] },
      trashed: { $ne: true },
    })
  }

  async findManyByRefs(refs: ReadonlyArray<string>): Promise<TableRecord[]> {
    const unique = [...new Set(refs.map(String))].filter(Boolean)
    if (unique.length === 0) return []

    return this.documents.list({
      $or: ReferenceFilter.referenceFilter(unique, ['slug']),
    })
  }

  async existingIds(ids: ReadonlyArray<string>): Promise<Set<string>> {
    const wanted = [...new Set(ids.map(String))].filter((id) =>
      OBJECT_ID_REGEX.test(id),
    )
    if (wanted.length === 0) return new Set()

    // No `trashed`: a trashed table still comes back, and so does its link.
    const docs = await this.collection()
      .find({ _id: { $in: wanted } }, { projection: { _id: 1 } })
      .toArray()
    return new Set(docs.map((doc) => String(doc._id)))
  }

  async namesByIds(ids: ReadonlyArray<string>): Promise<Map<string, string>> {
    const names = new Map<string, string>()
    const unique = [...new Set(ids)]
    if (unique.length === 0) return names

    const docs = await this.collection()
      .find({ _id: { $in: unique } }, { projection: { name: 1 } })
      .toArray()
    for (const doc of docs) {
      if (typeof doc.name === 'string') names.set(String(doc._id), doc.name)
    }
    return names
  }

  async ownsActiveTables(userId: string): Promise<boolean> {
    // An account belongs to the installation: its tables may live in any
    // workspace.
    const owned = await this.collection()
      .unscoped()
      .countDocuments({ owner: userId, trashed: false })
    return owned > 0
  }

  async pageMatching(page: TablePageCriteria): Promise<TableRecord[]> {
    const where = this.listFilter(page.criteria)
    const ownerName = page.sort['owner.name']
    // `owner` is a reference: `sort({ 'owner.name' })` on `find` sorts
    // nothing. The name comes from the users, by `$in`.
    if (ownerName) {
      const docs = await OwnerOrder.findPageOrderedByRef(
        this.collection(),
        new ScopedCollection(Database.systemDb, USER_MODEL),
        {
          where,
          field: 'owner',
          direction: ownerName,
          skip: page.skip,
          limit: page.limit,
        },
      )
      return this.documents.toEntities(docs)
    }

    // The collation only enters when the order is by text (name, slug).
    return this.documents.list(where, {
      sort: { ...page.sort },
      collation: TextCollation.textSortCollation(page.sort),
      skip: page.skip,
      limit: page.limit,
    })
  }

  async countMatching(criteria: TableListCriteria): Promise<number> {
    return this.collection().countDocuments(this.listFilter(criteria))
  }

  async loadInto(holder: Document, key: string): Promise<void> {
    await RefLoader.loadRefs([holder], key, this.collection())

    const value: unknown = holder[key]
    if (!Array.isArray(value)) return
    const items: unknown[] = value
    await this.documents.hydrate(items.filter(this.isLoadedTable))
  }

  /** The table `RefLoader.loadRefs` brought (document with `_id`), not the raw id. */
  private isLoadedTable(this: void, value: unknown): value is WithId<Document> {
    return typeof value === 'object' && value !== null && '_id' in value
  }

  /** Without explicit `trashed`, the trash stays out; `search` matches the name. */
  private listFilter(criteria: TableListCriteria): QueryFilter {
    const where: QueryFilter = { trashed: criteria.trashed }

    if (criteria.ids && criteria.ids.length > 0)
      where._id = { $in: [...criteria.ids] }
    if (criteria.type) where.type = criteria.type
    if (criteria.owners && criteria.owners.length > 0)
      where.owner = { $in: [...criteria.owners] }
    if (criteria.search) {
      where.name = {
        $regex: SearchPattern.normalize(criteria.search),
        $options: 'i',
      }
    }

    return where
  }

  private async one(filter: Document): Promise<Table | null> {
    const doc = await this.collection().findOne(filter)
    if (!doc) return null
    return this.toEntity(doc)
  }

  private async many(filter: Document): Promise<Table[]> {
    const docs = await this.collection().find(filter).toArray()
    return docs.map((doc) => this.toEntity(doc))
  }

  private toEntity(doc: WithId<Document>): Table {
    // Not hydrated: every reference is still an id.
    const item = this.documents.entity(doc)
    return Table.restore({
      id: item._id,
      name: item.name,
      slug: item.slug,
      description: item.description,
      logo: ObjectIds.idOfOrNull(item.logo),
      type: item.type,
      style: item.style,
      owner: ObjectIds.idOfOrNull(item.owner) ?? '',
      permissions: item.permissions,
      members: (item.members ?? []).map((member) => ({
        user: String(member.user),
        profile: member.profile,
      })),
      methods: item.methods,
      fieldOrderList: item.fieldOrderList ?? [],
      fieldOrderForm: item.fieldOrderForm ?? [],
      fieldOrderFilter: item.fieldOrderFilter ?? [],
      fieldOrderDetail: item.fieldOrderDetail ?? [],
      order: item.order,
      layoutFields: item.layoutFields,
      // A table written before the Drive integration has no key: the default of the model
      // only applies on insert, so the read fills it.
      googleDriveFields: GoogleDriveMappingDefaults.of(item.googleDriveFields),
      rowSlugFieldId: item.rowSlugFieldId,
      groups: (item.groups ?? []).map((group) => this.toGroup(group)),
      trashed: item.trashed,
      trashedAt: item.trashedAt,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    })
  }

  private toGroup(group: GroupConfiguration): TableGroup {
    const fields: string[] = []
    for (const field of group.fields ?? []) {
      const id = ObjectIds.idOfOrNull(field)
      if (id) fields.push(id)
    }
    return {
      id: group._id ?? null,
      slug: group.slug,
      name: group.name,
      fields,
      schema: group._schema ?? {},
      createdAt: this.dateAt(group, 'createdAt'),
      updatedAt: this.dateAt(group, 'updatedAt'),
    }
  }

  /** A stamp of a stored subdocument, which its type does not declare. */
  private dateAt(source: object, key: string): Date | null {
    const value: unknown = Reflect.get(source, key)
    if (value instanceof Date) return value
    return null
  }

  /**
   * The registry state the table writes. The id, the type and the stamps are
   * not rewritten; `_schema` and `fields` are the field paths'. The groups go
   * only when an edit reordered them: every rewrite stamps each group.
   */
  private toDocument(table: Table): Document {
    const state = table.snapshot()
    const doc: Document = {
      name: state.name,
      slug: state.slug,
      description: state.description,
      logo: state.logo,
      style: state.style,
      owner: state.owner,
      permissions: state.permissions,
      members: state.members.map((member) => ({ ...member })),
      methods: state.methods,
      fieldOrderList: state.fieldOrderList,
      fieldOrderForm: state.fieldOrderForm,
      fieldOrderFilter: state.fieldOrderFilter,
      fieldOrderDetail: state.fieldOrderDetail,
      order: state.order,
      layoutFields: state.layoutFields,
      googleDriveFields: state.googleDriveFields,
      rowSlugFieldId: state.rowSlugFieldId,
      trashed: state.trashed,
      trashedAt: state.trashedAt,
    }
    if (table.groupsChanged)
      doc.groups = state.groups.map((group) => ({
        _id: group.id ?? undefined,
        slug: group.slug,
        name: group.name,
        fields: [...group.fields],
        _schema: group.schema,
        createdAt: group.createdAt ?? undefined,
        updatedAt: group.updatedAt ?? undefined,
      }))
    return doc
  }
}
