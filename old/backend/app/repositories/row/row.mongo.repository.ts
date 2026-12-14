import { DATA_DRIVER, left, right, type DataDriver } from '@lowcodejs/shared'
import type {
  Either,
  Field,
  FieldValue,
  QueryFilter,
  QueryValue,
  RelationshipDefinition,
  Row,
  RowWriteDocument,
  Table,
  SerializedDocument,
  UpdateOperators,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import type { Document, WithId } from 'mongodb'

import { DataDriverChoice } from '#core/data-driver-choice'
import type { InvalidRawDocumentKey } from '#core/write-refusal'
import { FieldRepository } from '#repositories/field/field.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RelationshipLinkRepository } from '#repositories/relationship-link/relationship-link.repository'
import { SettingRepository } from '#repositories/setting/setting.repository'
import { ModelCast } from '#repositories/shared/model-cast'
import { ModelEntity } from '#repositories/shared/model-entity'
import { ObjectIds } from '#repositories/shared/object-id'
import { RowAssembly } from '#repositories/shared/row-assembly'
import type {
  RowBulkOperation,
  RowCollection,
} from '#repositories/shared/row-collection'
import type { RowDriver } from '#repositories/shared/row-driver'
import { RowLinks } from '#repositories/shared/row-links'
import { RowRefTree } from '#repositories/shared/row-ref-tree'
import type { RowStore } from '#repositories/shared/row-store'
import { MongoRowDriver } from '#repositories/shared/row-store-mongo'
import { PostgresRowDriver } from '#repositories/shared/row-store-postgres'
import { RowStores } from '#repositories/shared/row-stores'
import { TextCollation } from '#repositories/shared/text-collation'
import { TableRepository } from '#repositories/table/table.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'

import { RowRepository } from './row.repository'
import type {
  RowAudit,
  RowBatch,
  RowFieldValue,
  RowFindCriteria,
  RowGroupItemAdd,
  RowGroupItemDelete,
  RowGroupItemUpdate,
  RowHooks,
  RowListCriteria,
  RowMoveListPayload,
  RowPlainCriteria,
  RowReorderPayload,
  RowSlug,
  RowSlugSource,
  RowSourceImport,
  RowTable,
} from './row.repository'

/**
 * The raw driver document, with `ObjectId` in the ids, before the
 * `ModelEntity.toEntity` that brings it into the typed vocabulary.
 */
type RowDocument = WithId<Document>

// Batch of bulk writes (slugs, migrations): one database round trip per 500.
const BATCH_SIZE = 500

/**
 * The registered `RowRepository`: the rows of the database the installation
 * chose (`DATA_DRIVER`, decision #7). The registry pairs the contract with
 * this file only, so the choice of driver is made here, as a resolver over the
 * two (`domain.md` §11.1, Strategy with I/O): a TOTAL map over `DATA_DRIVER`,
 * so a new driver breaks the compilation instead of falling into Mongo. The
 * memory of the choice is the one the N:N pivot reads (`DataDriverChoice`).
 *
 * The assembled read (links, refs, defaults) lives here too: the link
 * hydration (`RowLinks`) and the ref tree (`RowRefTree`) are persistence
 * mechanisms over other tables' stores.
 */
@Service()
export default class RowMongoRepository extends RowRepository {
  private readonly mongo = new MongoRowDriver()
  private readonly postgres: PostgresRowDriver
  private readonly links: RowLinks
  private readonly stores: RowStores
  private readonly assembly: RowAssembly

  constructor(
    private readonly settings: SettingRepository,
    private readonly unitOfWork: UnitOfWork,
    fields: FieldRepository,
    tables: TableRepository,
    definitions: RelationshipDefinitionRepository,
    relationshipLinks: RelationshipLinkRepository,
  ) {
    super()
    this.postgres = new PostgresRowDriver(fields)
    this.stores = new RowStores(() => this.driver())
    const rows = async (table: RowTable): Promise<RowCollection> =>
      (await this.store(table)).collection()
    this.links = new RowLinks({
      definitions,
      fields,
      tables,
      links: relationshipLinks,
      rows,
    })
    const refTree = new RowRefTree(
      {
        byId: (id): Promise<Table | null> => tables.activeDetail(id),
        bySlug: (slug): Promise<Table | null> =>
          tables.activeDetailBySlug(slug),
      },
      rows,
    )
    this.assembly = new RowAssembly(this.links, refTree, () =>
      this.schemaEpoch(),
    )
  }

  /** The installation's driver. */
  private async driver(): Promise<RowDriver> {
    const BY_DRIVER = {
      [DATA_DRIVER.MONGO]: this.mongo,
      [DATA_DRIVER.POSTGRES]: this.postgres,
    } as const satisfies Record<DataDriver, RowDriver>

    const driver = await DataDriverChoice.resolve(() =>
      this.settings.storedDataDriver(),
    )
    return BY_DRIVER[driver]
  }

  // ── Store compilado ─────────────────────────────────────

  schemaEpoch(): number {
    return this.stores.schemaEpoch()
  }

  invalidate(tableId: string): void {
    this.stores.invalidate(tableId)
  }

  invalidateAll(): void {
    this.stores.invalidateAll()
  }

  /**
   * The store of a table's rows (`RowStores`). Mechanism of this
   * implementation, outside the contract: whoever is outside `repositories/` asks for the
   * intent. Only this layer's spec opens it (the Postgres translator over the
   * raw collection); the e2e fixture goes through the intents (`TableRows`).
   */
  async store(table: RowTable): Promise<RowStore> {
    return this.stores.open(table)
  }

  // ── Lifecycle ───────────────────────────────────────

  async sync(table: RowTable): Promise<void> {
    await this.store(table)
  }

  async drop(slug: string): Promise<void> {
    await (await this.driver()).drop(slug)
  }

  async rename(oldSlug: string, newSlug: string): Promise<void> {
    await (await this.driver()).rename(oldSlug, newSlug)
  }

  async renameField(
    table: RowTable,
    oldSlug: string,
    newSlug: string,
    group?: string,
  ): Promise<void> {
    const store = await this.store(table)
    await (await this.driver()).renameField(store, oldSlug, newSlug, group)
  }

  async ensureDatabase(dataDatabase: string): Promise<void> {
    await (await this.driver()).ensureDatabase(dataDatabase)
  }

  async ensurePivot(definition: RelationshipDefinition): Promise<void> {
    await (await this.driver()).ensurePivot(definition)
  }

  async dropPivot(definition: RelationshipDefinition): Promise<void> {
    await (await this.driver()).dropPivot(definition)
  }

  async ensureSourceIndex(table: RowTable): Promise<void> {
    const store = await this.store(table)
    await (await this.driver()).ensureSourceIndex(store)
  }

  async dropAll(): Promise<void> {
    await (await this.driver()).dropAll()
  }

  /**
   * The write queue of group items, per row. Creating, editing and deleting an item
   * is reading the array, changing it and writing the whole array: two requests at the same
   * time read the same array, and the second to write deleted the item of the
   * first. Serializes in the process; the real lock across instances
   * would require a version on the row, which Postgres (`updatedAt = now()`, in
   * microseconds) does not return equal to what it read.
   */
  private static readonly groupWrites = new Map<string, Promise<void>>()

  // Identity and timestamps: Mongo refuses `_id` in an update and the collection
  // stamps `createdAt`/`updatedAt` by itself. None of the three belongs to the caller.
  private static readonly IMMUTABLE_UPDATE_PATHS: ReadonlyArray<string> = [
    '_id',
    'createdAt',
    'updatedAt',
  ]

  // ── Assembled read ─────────────────────────────────────

  async findOne(
    table: RowTable,
    criteria: RowFindCriteria,
  ): Promise<Row | null> {
    const store = await this.store(table)
    let filter = criteria.filter
    if (!criteria.includeTrashed) filter = { ...filter, trashedAt: null }

    const row = await store.collection().findOne(filter)
    if (!row) return null
    return this.assembly.assembled(
      row,
      table,
      store,
      criteria.populate !== false,
    )
  }

  async findMany(table: RowTable, criteria: RowListCriteria): Promise<Row[]> {
    const store = await this.store(table)
    const tree = await this.assembly.refTreeOf(table, store, criteria.fields)

    const options: Document = { skip: criteria.skip, limit: criteria.limit }
    if (criteria.sort) {
      options.sort = criteria.sort
      // Integer and decimal live as text on Mongo: without the numeric collation,
      // 10 came before 3. `strength: 2` removes case. Only when the order
      // goes through a user field: the default one (date, _id) keeps using the index.
      const collation = TextCollation.textSortCollation(criteria.sort)
      if (collation) options.collation = collation
    }
    if (criteria.fields)
      options.projection = this.assembly.projectionFor(criteria.fields)

    const rows = await store
      .collection()
      .find(criteria.filter, options)
      .toArray()
    return this.assembly.assembledMany(
      rows,
      table,
      store,
      tree,
      criteria.fields,
    )
  }

  async findLiveByIds(table: RowTable, ids: string[]): Promise<Row[]> {
    if (ids.length === 0) return []
    const store = await this.store(table)
    const rows = await store
      .collection()
      .find({ _id: { $in: ids }, trashedAt: null })
      .toArray()
    return rows.map((row) =>
      this.assembly.transformRow(row, table.fields ?? [], store),
    )
  }

  async findByFieldValues(
    table: RowTable,
    fieldSlugs: string[],
    values: string[],
  ): Promise<Row[]> {
    if (fieldSlugs.length === 0 || values.length === 0) return []
    const store = await this.store(table)
    const docs = await store
      .collection()
      .find({
        $or: fieldSlugs.map((slug) => ({ [slug]: { $in: values } })),
        trashedAt: null,
      })
      .toArray()
    return docs.map((doc) =>
      this.assembly.transformRow(doc, table.fields ?? [], store),
    )
  }

  // ── Assembled write ─────────────────────────────────────

  async create(
    table: RowTable,
    data: RowWriteDocument,
    options: { readonly hooks: RowHooks; readonly beforeSave: boolean },
  ): Promise<Row> {
    const store = await this.store(table)
    const { data: document, pending } = this.links.extract(
      table.fields ?? [],
      data,
    )

    // Row and links in the same transaction: the cardinality failure throws and the
    // rollback undoes the row. `afterSave` after the commit: the script sends
    // e-mail and notification, and a ROLLBACK due to cardinality would not undo them.
    const { value: created } = await this.unitOfWork.run<never, RowDocument>(
      async () => {
        const inserted = await store.insert(document, {
          hooks: options.hooks,
          afterSave: false,
          beforeSave: options.beforeSave,
        })
        await this.links.persist(inserted._id.toString(), pending)
        return right(inserted)
      },
    )
    await store.afterSave(created, true, options.hooks)

    return this.assembly.assembled(created, table, store)
  }

  async update(
    table: RowTable,
    id: string,
    data: RowWriteDocument,
    options: { readonly hooks?: RowHooks } = {},
  ): Promise<Row | null> {
    const store = await this.store(table)
    const { data: document, pending } = this.links.extract(
      table.fields ?? [],
      data,
    )

    // The three paths the collection never lets an update rewrite. They arrive
    // because the use-case `beforeSave` builds the document from
    // `{ ...row lida, ...corpo }`, and the read row brings the natives along.
    for (const path of RowMongoRepository.IMMUTABLE_UPDATE_PATHS)
      delete document[path]

    const { value: row } = await this.unitOfWork.run<never, RowDocument | null>(
      async () => {
        // Links first: reconciles (and validates cardinality) before touching the
        // row, avoiding a partial update in case of violation.
        await this.links.persist(id, pending)
        return right(
          await store
            .collection()
            .findOneAndUpdate({ _id: id }, { $set: document }),
        )
      },
    )
    if (!row) return null

    // The update goes through the collection, without the store `save()` that fires
    // `afterSave`: whoever asks passes the scripts.
    if (options.hooks) await store.afterSave(row, false, options.hooks)

    return this.assembly.assembled(row, table, store)
  }

  async setField(
    table: RowTable,
    id: string,
    slug: string,
    value: FieldValue['value'],
  ): Promise<Row | null> {
    const store = await this.store(table)
    // Atomic update of the single field: does not revalidate unrelated required
    // fields that are null in legacy/draft rows.
    const row = await store
      .collection()
      .findOneAndUpdate({ _id: id }, { $set: { [slug]: value } })
    if (!row) return null
    return this.assembly.assembled(row, table, store)
  }

  async findOneAndUpdate(
    table: RowTable,
    filter: QueryFilter,
    update: UpdateOperators,
  ): Promise<Row | null> {
    const store = await this.store(table)
    const row = await store.collection().findOneAndUpdate(filter, update)
    if (!row) return null
    return this.assembly.assembled(row, table, store)
  }

  /** Runs `write` after every group write already queued on the row. */
  private async inGroupQueue<T>(
    table: RowTable,
    rowId: string,
    write: () => Promise<T>,
  ): Promise<T> {
    // The row `_id` is already unique; the slug goes in only to read better when debugging.
    const key = table.slug.concat(':', rowId)
    const previous = RowMongoRepository.groupWrites.get(key)

    let release: () => void = () => undefined
    const mine = new Promise<void>((resolve) => {
      release = resolve
    })
    const tail = (async (): Promise<void> => {
      await previous
      await mine
    })()
    RowMongoRepository.groupWrites.set(key, tail)

    try {
      await previous
      return await write()
    } finally {
      release()
      if (RowMongoRepository.groupWrites.get(key) === tail) {
        RowMongoRepository.groupWrites.delete(key)
      }
    }
  }

  async addGroupItem(payload: RowGroupItemAdd, hooks: RowHooks): Promise<Row> {
    return this.inGroupQueue(payload.table, payload.rowId, async () => {
      const store = await this.store(payload.table)

      const found = await store.collection().findOne({ _id: payload.rowId })
      if (!found) throw new Error('Row not found')

      const current: unknown = found[payload.groupFieldSlug]
      const items: unknown[] = []
      if (Array.isArray(current)) {
        const stored: unknown[] = current
        items.push(...stored)
      }
      items.push(payload.data)

      found[payload.groupFieldSlug] = items
      const row = await this.saveGroup(
        store,
        found,
        payload.groupFieldSlug,
        hooks,
      )
      return this.assembly.assembled(row, payload.table, store)
    })
  }

  async updateGroupItem(
    payload: RowGroupItemUpdate,
    hooks: RowHooks,
  ): Promise<Row> {
    return this.inGroupQueue(payload.table, payload.rowId, async () => {
      const store = await this.store(payload.table)

      const found = await store.collection().findOne({ _id: payload.rowId })
      if (!found) throw new Error('Row not found')

      const items = this.rawGroupItems(found, payload.groupFieldSlug)
      if (!items) throw new Error('Group field not found')

      const index = items.findIndex(
        (item) => String(item._id) === payload.itemId,
      )
      if (index < 0) throw new Error('Item not found')

      // Merges into the item, and the item timestamp.
      items[index] = { ...items[index], ...payload.data, updatedAt: new Date() }
      found[payload.groupFieldSlug] = items
      const row = await this.saveGroup(
        store,
        found,
        payload.groupFieldSlug,
        hooks,
      )
      return this.assembly.assembled(row, payload.table, store)
    })
  }

  async deleteGroupItem(
    payload: RowGroupItemDelete,
    hooks: RowHooks,
  ): Promise<boolean> {
    return this.inGroupQueue(payload.table, payload.rowId, async () => {
      const store = await this.store(payload.table)

      const found = await store.collection().findOne({ _id: payload.rowId })
      if (!found) return false

      const items = this.rawGroupItems(found, payload.groupFieldSlug)
      if (!items) return false

      const remaining = items.filter(
        (item) => String(item._id) !== payload.itemId,
      )
      if (remaining.length === items.length) return false

      found[payload.groupFieldSlug] = remaining
      await this.saveGroup(store, found, payload.groupFieldSlug, hooks)
      return true
    })
  }

  /**
   * Writes only the group array and runs `afterSave` outside the transaction: the script
   * sends e-mail and notification, and a ROLLBACK would not undo them.
   */
  private async saveGroup(
    store: RowStore,
    found: RowDocument,
    slug: string,
    hooks: RowHooks,
  ): Promise<RowDocument> {
    const { value: row } = await this.unitOfWork.run<never, RowDocument>(
      async () =>
        right(
          await store.save(found, { hooks, paths: [slug], afterSave: false }),
        ),
    )
    await store.afterSave(row, false, hooks)
    return row
  }

  /** The items of a group in the raw document: a subdocument list, or nothing. */
  private rawGroupItems(row: RowDocument, slug: string): Document[] | null {
    const value: unknown = row[slug]
    if (!Array.isArray(value)) return null
    const items: unknown[] = value
    return items.filter((item) => ModelCast.isPlainObject(item))
  }

  // ── Raw write ────────────────────────────────────────

  async updateMany(
    table: RowTable,
    filter: QueryFilter,
    set: QueryFilter,
  ): Promise<number> {
    const store = await this.store(table)
    const result = await store.collection().updateMany(filter, { $set: set })
    return result.modifiedCount
  }

  async deleteOne(table: RowTable, id: string): Promise<boolean> {
    const store = await this.store(table)
    const result = await store.collection().findOneAndDelete({ _id: id })
    return result !== null
  }

  /** The `creator` of the batch write filter of the contributor guest. */
  private creatorFilter(creatorId?: string): Document {
    if (!creatorId || !ObjectIds.isObjectId(creatorId)) return {}
    return { creator: ObjectIds.toObjectId(creatorId) }
  }

  async reorder(payload: RowReorderPayload): Promise<number> {
    const creator = this.creatorFilter(payload.creatorId)
    const operations: RowBulkOperation[] = payload.items
      .filter((item) => ObjectIds.isObjectId(item._id))
      .map((item) => ({
        updateOne: {
          filter: {
            _id: ObjectIds.toObjectId(item._id),
            trashedAt: null,
            ...creator,
          },
          // The order field is TEXT_SHORT/INTEGER: persists as a string, same
          // as what the normal update writes.
          update: { $set: { [payload.fieldSlug]: String(item.order) } },
        },
      }))
    if (operations.length === 0) return 0

    const store = await this.store(payload.table)
    const result = await store.collection().bulkWrite(operations)
    return result.modifiedCount
  }

  async moveList(payload: RowMoveListPayload): Promise<number> {
    const creator = this.creatorFilter(payload.creatorId)
    const operations: RowBulkOperation[] = payload.items
      .filter((item) => ObjectIds.isObjectId(item._id))
      .map((item) => {
        const set: Record<string, string[] | string> = {
          [payload.listFieldSlug]: payload.listValue,
        }
        // The order field is TEXT_SHORT/INTEGER: persists as a string, same as
        // what `reorder` and the normal update write.
        if (payload.orderFieldSlug && item.order !== null) {
          set[payload.orderFieldSlug] = String(item.order)
        }
        return {
          updateOne: {
            filter: { _id: ObjectIds.toObjectId(item._id), ...creator },
            update: { $set: set },
          },
        }
      })
    if (operations.length === 0) return 0

    const store = await this.store(payload.table)
    const result = await store.collection().bulkWrite(operations)
    return result.modifiedCount
  }

  async setFieldValue(
    table: RowTable,
    id: string,
    slug: string,
    value: FieldValue['value'],
  ): Promise<void> {
    const store = await this.store(table)
    await store.collection().updateOne({ _id: id }, { $set: { [slug]: value } })
  }

  async insertRaw(
    table: RowTable,
    row: RowWriteDocument,
    creator?: string,
  ): Promise<Either<InvalidRawDocumentKey, Row>> {
    const unsafe = RowRepository.unsafeRawDocumentKey(row)
    if (unsafe) return left({ key: unsafe })

    const store = await this.store(table)

    const { _id, createdAt, updatedAt, ...data } = row
    if (creator) data.creator = creator
    // Raw on purpose: without the user scripts (`beforeSave`/`afterSave`).
    const prepared = store.prepare(data)
    const result = await store.collection().insertOne(prepared)
    const plain = ModelEntity.toEntity<SerializedDocument>({}, prepared)
    const now = new Date()
    return right({
      ...plain,
      _id: result.insertedId.toString(),
      createdAt: now,
      updatedAt: now,
      trashedAt: null,
    })
  }

  async insertManyRaw(
    table: RowTable,
    rows: RowWriteDocument[],
  ): Promise<string[]> {
    if (rows.length === 0) return []
    const store = await this.store(table)
    const { insertedIds } = await store.collection().insertMany(rows)
    return Object.values(insertedIds).map((id) => String(id))
  }

  async importFromSource(
    table: RowTable,
    batch: RowSourceImport,
  ): Promise<number> {
    if (batch.items.length === 0) return 0
    const store = await this.store(table)
    const collection = store.collection()

    // `updateOne` always stamps `updatedAt` (and the `updater`), so the driver
    // counts every matching row as modified, changing or not: reapplying the
    // same plan counted the rows again. An equal row leaves the batch.
    const existing = await collection
      .find({
        '_source.connectionId': batch.connectionId,
        '_source.sourceId': { $in: batch.items.map((item) => item.sourceId) },
      })
      .toArray()
    const bySourceId = new Map(
      existing.map((doc) => [this.sourceIdOf(doc), doc]),
    )
    // JSON as the common form: an id becomes its text and a date becomes ISO, on both
    // sides. A value whose type the cast changes counts as changed.
    const same = (a: unknown, b: unknown): boolean =>
      JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

    const now = new Date()
    const operations: RowBulkOperation[] = []
    for (const item of batch.items) {
      const doc = bySourceId.get(item.sourceId)
      if (
        doc &&
        Object.entries(item.values).every(([slug, value]) =>
          same(value, doc[slug]),
        )
      )
        continue

      operations.push({
        updateOne: {
          filter: {
            '_source.connectionId': batch.connectionId,
            '_source.sourceId': item.sourceId,
          },
          update: {
            $set: { ...item.values, updater: batch.userId, updatedAt: now },
            $setOnInsert: {
              _source: {
                connectionId: batch.connectionId,
                collection: batch.collection,
                sourceId: item.sourceId,
              },
              creator: batch.userId,
              createdAt: now,
              status: 'published',
              trashedAt: null,
            },
          },
          upsert: true,
        },
      })
    }
    if (operations.length === 0) return 0

    const result = await collection.bulkWrite(operations, { ordered: false })
    return result.upsertedCount + result.modifiedCount
  }

  /** The source id the import stamped on the row (`_source.sourceId`). */
  private sourceIdOf(doc: Document): string {
    const source: unknown = doc._source
    if (typeof source !== 'object' || source === null) return ''
    if (!('sourceId' in source)) return ''
    return ObjectIds.idOfOrNull(source.sourceId) ?? ''
  }

  async rewriteRows(
    table: RowTable,
    rewrite: (
      row: RowWriteDocument,
    ) => Readonly<Record<string, unknown>> | null,
  ): Promise<number> {
    const collection = (await this.store(table)).collection()
    let changed = 0
    // The write does not remove rows from the read set (no filter), so the `skip`
    // by `_id` neither skips nor repeats rows.
    for (let skip = 0; ; skip += BATCH_SIZE) {
      const batch = await collection
        .find({}, { sort: { _id: 1 }, skip, limit: BATCH_SIZE })
        .toArray()
      for (const row of batch) {
        const set = rewrite(row)
        if (!set) continue
        await collection.updateOne({ _id: row._id }, { $set: set })
        changed += 1
      }
      if (batch.length < BATCH_SIZE) break
    }
    return changed
  }

  // ── Raw read ────────────────────────────────────────

  async findPlain(table: RowTable, criteria: RowPlainCriteria): Promise<Row[]> {
    const store = await this.store(table)
    const rows = await store
      .collection()
      .find(criteria.filter, {
        sort: criteria.sort,
        skip: criteria.skip,
        limit: criteria.limit,
      })
      .toArray()
    return rows.map((row) => ModelEntity.toEntity<Row>({}, row))
  }

  async findAllRaw(
    table: RowTable,
    options: {
      readonly filter?: QueryFilter
      readonly linkFields?: Field[]
    } = {},
  ): Promise<RowWriteDocument[]> {
    const store = await this.store(table)
    let query: QueryFilter = { trashedAt: null }
    if (options.filter) query = { $and: [query, options.filter] }
    const docs = await store.collection().find(query).toArray()
    if (options.linkFields) await this.links.hydrate(options.linkFields, docs)
    return docs.map((doc): RowWriteDocument => ({ ...doc }))
  }

  async findFieldsById(
    table: RowTable,
    id: string,
    paths: string[],
  ): Promise<RowWriteDocument | null> {
    const store = await this.store(table)
    const projection: Document = {}
    for (const path of paths) projection[path] = 1
    const row = await store.collection().findOne({ _id: id }, { projection })
    if (!row) return null
    return { ...row }
  }

  async distinctValues(
    table: RowTable,
    slug: string,
    filter: QueryFilter,
  ): Promise<unknown[]> {
    const store = await this.store(table)
    return store.collection().distinct(slug, filter)
  }

  async count(table: RowTable, filter: QueryFilter): Promise<number> {
    const store = await this.store(table)
    return store.collection().countDocuments(filter)
  }

  async countByValue(
    table: RowTable,
    slug: string,
    value: QueryValue,
    options: {
      readonly excludeId?: string | null
      readonly includeTrashed?: boolean
    } = {},
  ): Promise<number> {
    const store = await this.store(table)
    const filter: QueryFilter = { [slug]: value }
    if (!options.includeTrashed) filter.trashedAt = null
    if (options.excludeId) filter._id = { $ne: options.excludeId }
    return store.collection().countDocuments(filter)
  }

  async idsByValue(
    table: RowTable,
    slug: string,
    value: string,
    page: { readonly skip: number; readonly limit: number },
  ): Promise<string[]> {
    const store = await this.store(table)
    const rows = await store
      .collection()
      .find(
        { [slug]: value },
        { projection: { _id: 1 }, skip: page.skip, limit: page.limit },
      )
      .toArray()
    return rows.map((row) => String(row._id))
  }

  async filledValues(
    table: RowTable,
    slug: string,
    excludeId?: string,
  ): Promise<RowFieldValue[]> {
    const store = await this.store(table)
    const filter: QueryFilter = {
      [slug]: { $ne: null, $exists: true },
      trashedAt: null,
    }
    if (excludeId) filter._id = { $ne: excludeId }
    const rows = await store
      .collection()
      .find(filter, { projection: { _id: 1, [slug]: 1 } })
      .toArray()
    return rows.map((row) => {
      const value: unknown = row[slug]
      return { id: String(row._id), value }
    })
  }

  async listPaths(table: RowTable): Promise<Set<string>> {
    const store = await this.store(table)
    const paths = new Set<string>()
    for (const [path, spec] of Object.entries(store.fields)) {
      if (spec.kind === 'array') paths.add(path)
    }
    return paths
  }

  // ── Slug compartilhavel ─────────────────────────────────

  async rowSlugs(table: RowTable, excludeId?: string): Promise<string[]> {
    const store = await this.store(table)
    const filter: QueryFilter = {}
    if (excludeId) filter._id = { $ne: excludeId }
    const slugs = await store.collection().distinct('sharedRowSlug', filter)
    return slugs.filter(
      (value): value is string => typeof value === 'string' && value.length > 0,
    )
  }

  async slugSources(
    table: RowTable,
    fieldSlug: string | null,
    options: { readonly pending: boolean },
  ): Promise<RowSlugSource[]> {
    const store = await this.store(table)
    const projection: Document = { _id: 1 }
    if (fieldSlug) projection[fieldSlug] = 1

    let rows: RowDocument[]
    if (options.pending && fieldSlug) {
      rows = await store
        .collection()
        .find(
          { sharedRowSlug: null, [fieldSlug]: { $nin: [null, ''] } },
          { projection },
        )
        .toArray()
    } else {
      // The trash goes in: the slug is unique in the whole collection, and the
      // restored row comes back with its link.
      rows = await store
        .collection()
        .find({}, { projection, includeHidden: true })
        .toArray()
    }

    return rows.map((row) => {
      let value: unknown = null
      if (fieldSlug) value = row[fieldSlug]
      return { id: String(row._id), value }
    })
  }

  async setSlugs(
    table: RowTable,
    slugs: RowSlug[],
    options: { readonly onlyEmpty: boolean },
  ): Promise<void> {
    if (slugs.length === 0) return
    const collection = (await this.store(table)).collection()

    if (options.onlyEmpty) {
      // ponytail: one `updateOne` per row, no batch. Runs when the slug field
      // changes (and on the friendly link 404), not on the write path.
      for (const item of slugs) {
        await collection.updateOne(
          { _id: item.id, sharedRowSlug: null },
          { $set: { sharedRowSlug: item.slug } },
        )
      }
      return
    }

    for (let start = 0; start < slugs.length; start += BATCH_SIZE) {
      const operations: RowBulkOperation[] = slugs
        .slice(start, start + BATCH_SIZE)
        .map((item) => ({
          updateOne: {
            filter: { _id: ObjectIds.toObjectId(item.id) },
            update: { $set: { sharedRowSlug: item.slug } },
          },
        }))
      await collection.bulkWrite(operations)
    }
  }

  // ── Link ─────────────────────────────────────────────

  async linkFilter(
    field: Field,
    otherIds: string[],
  ): Promise<QueryFilter | null> {
    return this.links.filter(field, otherIds)
  }

  async emptyLinkFilter(field: Field): Promise<QueryFilter | null> {
    return this.links.emptyFilter(field)
  }

  // ── Trash ─────────────────────────────────────────────

  async bulkTrash(batch: RowBatch): Promise<number> {
    const store = await this.store(batch.table)
    const result = await store
      .collection()
      .updateMany(this.batchFilter(batch, { trashedAt: null }), {
        $set: { trashedAt: new Date() },
      })
    return result.modifiedCount
  }

  async bulkRestore(batch: RowBatch): Promise<number> {
    const store = await this.store(batch.table)
    const result = await store
      .collection()
      .updateMany(this.batchFilter(batch, { trashedAt: { $ne: null } }), {
        $set: { trashedAt: null },
      })
    return result.modifiedCount
  }

  async deletableIds(batch: RowBatch): Promise<string[]> {
    const store = await this.store(batch.table)
    const rows = await store
      .collection()
      .find(this.batchFilter(batch, { trashedAt: { $ne: null } }), {
        projection: { _id: 1 },
      })
      .toArray()
    return rows.map((row) => String(row._id))
  }

  async bulkDelete(batch: RowBatch): Promise<number> {
    const store = await this.store(batch.table)
    const result = await store
      .collection()
      .deleteMany(this.batchFilter(batch, { trashedAt: { $ne: null } }))
    return result.deletedCount
  }

  async emptyTrash(table: RowTable, creatorId?: string): Promise<number> {
    const store = await this.store(table)
    const result = await store.collection().deleteMany({
      trashedAt: { $ne: null },
      ...(creatorId && { creator: creatorId }),
    })
    return result.deletedCount
  }

  /** The batch filter: the ids, the trash state and the owner, if any. */
  private batchFilter(batch: RowBatch, state: Document): Document {
    return {
      _id: { $in: batch.ids },
      ...state,
      ...(batch.creatorId && { creator: batch.creatorId }),
    }
  }

  // ── One field across all rows ─────────────────────────

  async pullValues(
    table: RowTable,
    fieldSlug: string,
    ids: string[],
  ): Promise<number> {
    if (ids.length === 0) return 0
    const store = await this.store(table)
    const result = await store
      .collection()
      .updateMany(
        { [fieldSlug]: { $in: ids } },
        { $pull: { [fieldSlug]: { $in: ids } } },
      )
    return result.modifiedCount
  }

  async clearField(table: RowTable, fieldSlug: string): Promise<number> {
    const store = await this.store(table)
    // `$unset`, not `null`: the field ceases to exist, and on Mongo the key
    // disappears from the read row as it does on Postgres (omitted `NULL` column).
    const result = await store
      .collection()
      .updateMany(
        { [fieldSlug]: { $ne: null } },
        { $unset: { [fieldSlug]: '' } },
      )
    return result.modifiedCount
  }

  async clearFieldValue(
    table: RowTable,
    fieldSlug: string,
    value: string,
  ): Promise<number> {
    const store = await this.store(table)
    // the collection cast converts `value` (string) to ObjectId by the FK path type.
    const result = await store
      .collection()
      .updateMany({ [fieldSlug]: value }, { $set: { [fieldSlug]: null } })
    return result.modifiedCount
  }

  // ── Reads without hydrating ───────────────────────────────

  async fieldValues(
    table: RowTable,
    slug: string,
    options: {
      readonly group?: string
      readonly includeTrashed?: boolean
    } = {},
  ): Promise<unknown[]> {
    const store = await this.store(table)
    const { group } = options
    const path = group ?? slug
    let filter: Document = { trashedAt: null }
    if (options.includeTrashed) filter = {}
    const rows = await store
      .collection()
      .find(filter, { projection: { [path]: 1 } })
      .toArray()
    if (!group) return rows.map((row): unknown => row[slug])
    return rows.flatMap((row) => {
      const items: unknown = row[group]
      if (!Array.isArray(items)) return []
      return items.map((item) => {
        if (!ModelCast.isPlainObject(item)) return undefined
        return item[slug]
      })
    })
  }

  async countReferences(
    table: RowTable,
    paths: string[],
    value: string,
  ): Promise<number> {
    const store = await this.store(table)
    // A table with an outdated blob has a path the store does not know, and
    // asking for it blows up in the Postgres translator.
    const known = paths.filter((path) => store.hasPath(path))
    if (known.length === 0) return 0
    return store.collection().countDocuments({
      $or: known.map((path) => ({ [path]: value })),
    })
  }

  async countLive(table: RowTable): Promise<number> {
    const store = await this.store(table)
    return store.collection().countDocuments({ trashedAt: null })
  }

  async findAudit(table: RowTable, id: string): Promise<RowAudit | null> {
    const store = await this.store(table)
    const row = await store
      .collection()
      .findOne(
        { _id: id },
        { projection: { creator: 1, updater: 1, createdAt: 1, updatedAt: 1 } },
      )
    if (!row) return null
    return {
      creator: row.creator,
      updater: row.updater,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }
  }
}
