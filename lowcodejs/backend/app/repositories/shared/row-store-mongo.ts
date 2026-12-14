import { FieldRules, NUMERIC_FIELD_FORMATS } from '@lowcodejs/shared'
import {
  FIELD_TYPE,
  RELATIONSHIP_STORAGE,
  RelationshipStorage,
} from '@lowcodejs/shared'
import type { Field, RelationshipDefinition, Merge } from '@lowcodejs/shared'
import type {
  AnyBulkWriteOperation,
  BulkWriteOptions,
  BulkWriteResult,
  Db,
  Document,
  FindCursor,
  FindOneAndUpdateOptions,
  InsertManyResult,
  InsertOneResult,
  UpdateOptions,
  UpdateResult,
  WithId,
} from 'mongodb'

import { logger } from '#core/logger'
import { WRITE_REFUSAL, WriteRefusalError } from '#core/write-refusal'
import { Database } from '#repositories/shared/database'
import { ModelIndexes } from '#repositories/shared/ensure-indexes'
import { TEXT_COLLATION } from '#repositories/shared/owner-order'
import type { RowCollection } from '#repositories/shared/row-collection'
import { RowDriver } from '#repositories/shared/row-driver'
import type { RowDriverOpenInput } from '#repositories/shared/row-driver'
import type { RowStoreInput } from '#repositories/shared/row-store'
import { RowStore } from '#repositories/shared/row-store'
import type { ReadOptions } from '#repositories/shared/scoped-collection'
import { ScopedCollection } from '#repositories/shared/scoped-collection'

export type MongoRowStoreInput = Merge<
  RowStoreInput,
  {
    /** The data database of the current plan, resolved on every access. */
    db: () => Db
    /**
     * Top-level paths of numeric fields (TEXT_SHORT INTEGER/DECIMAL). The value
     * is stored as a string, so the plain sort ordered them as text
     * (10, 12, 3, 7).
     */
    numericPaths?: ReadonlySet<string>
  }
>

class MongoRowCollection extends ScopedCollection<Document> {
  constructor(
    db: () => Db,
    definition: ConstructorParameters<typeof ScopedCollection>[1],
    private readonly numericPaths: ReadonlySet<string>,
  ) {
    super(db, definition)
  }

  /**
   * A sorted read sorts like people do: text case-insensitive (collation pt) and
   * numeric fields by number. Without sort, the usual `find`.
   */
  override find(
    filter: Document = {},
    options?: ReadOptions,
  ): FindCursor<WithId<Document>> {
    if (!options?.sort) return super.find(filter, options)

    const pipeline = MongoRowStore.numericSortPipeline(
      filter,
      options,
      this.numericPaths,
    )
    if (!pipeline) {
      return super.find(filter, { ...options, collation: TEXT_COLLATION })
    }

    // The read contract (`RowCollection.find`) only exposes `toArray()`, which
    // the aggregation cursor also has; the `FindCursor` type is the one of the
    // inherited `ScopedCollection`. Rows have no `hidden` field, so the
    // caller projection is the only one to apply.
    const cursor = this.aggregate(pipeline, { collation: TEXT_COLLATION })
    // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- `mongodb` package boundary: AggregationCursor and FindCursor are sibling classes, and the read contract only reads `toArray()`
    return cursor as unknown as FindCursor<WithId<Document>>
  }

  /**
   * A unique index violated on the row (1:1 of the relationship) comes out as the same
   * refusal as the Postgres driver (`UNIQUE_VIOLATION`, the 409 the use-case
   * translates), and not as a raw error that the use-case catch turned into a 500.
   */
  private translateDuplicate(error: unknown): unknown {
    if (WriteRefusalError.isDuplicateKey(error)) {
      return new WriteRefusalError({ kind: WRITE_REFUSAL.UNIQUE_VIOLATION })
    }
    return error
  }

  /** A write that translates the violated unique index into the row refusal. */
  private async guarded<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write()
    } catch (error) {
      throw this.translateDuplicate(error)
    }
  }

  override async insertOne(doc: Document): Promise<InsertOneResult<Document>> {
    return this.guarded(() => super.insertOne(doc))
  }

  override async insertMany(
    docs: Document[],
    options?: BulkWriteOptions,
  ): Promise<InsertManyResult<Document>> {
    return this.guarded(() => super.insertMany(docs, options))
  }

  override async updateOne(
    filter: Document,
    update: Document,
    options?: UpdateOptions,
  ): Promise<UpdateResult<Document>> {
    return this.guarded(() => super.updateOne(filter, update, options))
  }

  override async updateMany(
    filter: Document,
    update: Document,
    options?: UpdateOptions,
  ): Promise<UpdateResult<Document>> {
    return this.guarded(() => super.updateMany(filter, update, options))
  }

  override async findOneAndUpdate(
    filter: Document,
    update: Document,
    options: Merge<FindOneAndUpdateOptions, { includeHidden?: boolean }> = {},
  ): Promise<WithId<Document> | null> {
    return this.guarded(() => super.findOneAndUpdate(filter, update, options))
  }

  override async bulkWrite(
    operations: AnyBulkWriteOperation<Document>[],
    options?: BulkWriteOptions,
  ): Promise<BulkWriteResult> {
    return this.guarded(() => super.bulkWrite(operations, options))
  }
}

/**
 * The `RowStore` over `mongodb`: `collection()` is the usual
 * `ScopedCollection` (id cast, defaults, timestamps, `strict`), which already honors the
 * `RowCollection` grammar without an adapter — and the same one the system
 * models use.
 */
export class MongoRowStore extends RowStore {
  private readonly rows: ScopedCollection<Document>

  constructor(input: MongoRowStoreInput) {
    super(input)
    this.rows = new MongoRowCollection(
      input.db,
      this.definition,
      input.numericPaths ?? new Set(),
    )
  }

  collection(): RowCollection {
    return this.rows
  }

  /** The slugs of the live top-level numeric fields (INTEGER/DECIMAL). */
  static numericFieldPaths(fields: Field[]): Set<string> {
    const paths = new Set<string>()
    for (const field of fields) {
      if (field.trashed || field.type !== FIELD_TYPE.TEXT_SHORT) continue
      if (field.format && NUMERIC_FIELD_FORMATS.has(field.format))
        paths.add(field.slug)
    }
    return paths
  }

  /**
   * The pipeline of a `find` sorted by a numeric field, or `null` when the
   * sort touches none (then the plain `find`, with collation, solves it).
   *
   * Mongo `find` does not sort by expression: the converted value
   * (`$convert` to double, invalid text becomes null and goes to the start in
   * ASC, like the absent one) goes into a temporary field, `$sort` uses it instead
   * of the path, and the field leaves before the caller projection.
   */
  static numericSortPipeline(
    filter: Document,
    options: ReadOptions | undefined,
    numericPaths: ReadonlySet<string>,
  ): Document[] | null {
    const sort = options?.sort
    if (!sort || typeof sort !== 'object' || Array.isArray(sort)) return null
    const entries = Object.entries(sort)
    if (!entries.some(([path]) => numericPaths.has(path))) return null

    const computed: Document = {}
    const order: Document = {}
    entries.forEach(([path, direction], index) => {
      let value: 1 | -1 = 1
      if (
        direction === -1 ||
        direction === 'desc' ||
        direction === 'descending'
      )
        value = -1
      if (!numericPaths.has(path)) {
        order[path] = value
        return
      }
      const key = `__sortNumeric${index}`
      computed[key] = {
        $convert: {
          input: `$${path}`,
          to: 'double',
          onError: null,
          onNull: null,
        },
      }
      order[key] = value
    })

    const pipeline: Document[] = [
      { $match: filter },
      { $addFields: computed },
      { $sort: order },
    ]
    if (options?.skip) pipeline.push({ $skip: options.skip })
    if (options?.limit) pipeline.push({ $limit: options.limit })
    pipeline.push({ $unset: Object.keys(computed) })
    if (options?.projection && Object.keys(options.projection).length > 0)
      pipeline.push({ $project: options.projection })
    return pipeline
  }
}

/** The Mongo driver: one collection per `table.slug` in the environment data database. */
export class MongoRowDriver extends RowDriver {
  async open(input: RowDriverOpenInput): Promise<RowStore> {
    const store = new MongoRowStore({
      id: input.id,
      slug: input.slug,
      fields: input.fields,
      db: (): Db => Database.dataDb(),
      numericPaths: MongoRowStore.numericFieldPaths(input.table.fields ?? []),
    })

    await this.ensureCollection(input.slug)
    // The `index: true` of `sharedRowSlug` the schema declared, as
    // `autoIndex` did: once per compile, and a failure only logs.
    await ModelIndexes.ensureIndexes(Database.dataDb(), store.definition)
    await this.ensureOneToOneIndexes(input.slug, input.table.fields ?? [])
    return store
  }

  /**
   * 1:1 holds on both drivers: Postgres guarantees it by the unique index of the
   * FK column (`postgres-column-map`), and here the same index, partial so
   * null does not count. Without it Mongo accepted the second child.
   * A database with a stored duplicate does not create the index: it only logs.
   */
  private async ensureOneToOneIndexes(
    slug: string,
    fields: Field[],
  ): Promise<void> {
    for (const field of fields) {
      if (field.type !== FIELD_TYPE.RELATIONSHIP || field.trashed) continue
      if (
        RelationshipStorage.roleOfField(field) !== RELATIONSHIP_STORAGE.OWNS_FK
      )
        continue
      if (!FieldRules.isOneToOneOwner(field)) continue

      try {
        await Database.dataDb()
          .collection(slug)
          .createIndex(
            { [field.slug]: 1 },
            {
              unique: true,
              partialFilterExpression: { [field.slug]: { $type: 'objectId' } },
              name: `one_to_one_${field.slug}`,
            },
          )
      } catch (error) {
        logger.error(
          { err: error },
          `[mongo-row-driver] indice 1:1 de ${slug}.${field.slug}:`,
        )
      }
    }
  }

  /** The former `model.createCollection()`: exists, and does not fail if it already existed. */
  private async ensureCollection(slug: string): Promise<void> {
    const db = Database.dataDb()
    const existing = await db
      .listCollections({ name: slug }, { nameOnly: true })
      .toArray()
    if (existing.length > 0) return
    try {
      await db.createCollection<Document>(slug)
    } catch (error) {
      // Race between two requests: the second loses and that is fine.
      if (
        !(error instanceof Error) ||
        !error.message.includes('already exists')
      )
        throw error
    }
  }

  async drop(slug: string): Promise<void> {
    const db = Database.dataDb()
    const collections = await db
      .listCollections({ name: slug }, { nameOnly: true })
      .toArray()
    if (collections.length > 0) await db.dropCollection(slug)
  }

  async rename(oldSlug: string, newSlug: string): Promise<void> {
    await Database.dataDb().renameCollection(oldSlug, newSlug)
  }

  async renameField(
    store: RowStore,
    oldSlug: string,
    newSlug: string,
    group?: string,
  ): Promise<void> {
    if (!group) {
      await store
        .collection()
        .updateMany({}, { $rename: { [oldSlug]: newSlug } })
      return
    }
    // `$rename` does not work on lists: the group item is rewritten by
    // pipeline — copies the new key of each item and deletes the old one.
    await store.collection().updateMany({ [group]: { $exists: true } }, [
      {
        $set: {
          [group]: {
            $map: {
              input: `$${group}`,
              as: 'item',
              in: {
                $mergeObjects: ['$$item', { [newSlug]: `$$item.${oldSlug}` }],
              },
            },
          },
        },
      },
      { $unset: `${group}.${oldSlug}` },
    ])
  }

  /** Mongo creates the database on the first write: nothing to do. */
  async ensureDatabase(): Promise<void> {}

  /** N:N links live in `relationship-links`, in the system: nothing to do. */
  ensurePivot(definition: RelationshipDefinition): Promise<void> {
    void definition
    return Promise.resolve()
  }

  dropPivot(definition: RelationshipDefinition): Promise<void> {
    void definition
    return Promise.resolve()
  }

  async ensureSourceIndex(store: RowStore): Promise<void> {
    await Database.dataDb()
      .collection(store.slug)
      .createIndex(
        { '_source.connectionId': 1, '_source.sourceId': 1 },
        {
          unique: true,
          partialFilterExpression: { '_source.sourceId': { $exists: true } },
          name: 'installation_import_source_idx',
        },
      )
  }

  async dropAll(): Promise<void> {
    const db = Database.dataDb()
    const collections = await db.listCollections().toArray()
    for (const collection of collections) {
      await db.dropCollection(collection.name)
    }
  }
}
