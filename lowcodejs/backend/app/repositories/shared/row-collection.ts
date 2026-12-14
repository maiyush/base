import type {
  AnyBulkWriteOperation,
  CollationOptions,
  Document,
  ObjectId,
  WithId,
} from 'mongodb'

import type { AnyModelDefinition } from '#core/define-model'

export type RowFindOptions = {
  projection?: Document
  sort?: Document
  /**
   * Mongo text comparison rule (numeric ordering inside the
   * string, case-insensitive). Postgres ignores it: there the column already has the right type
   * (`bigint`/`numeric`) and text sorts by the database collation.
   */
  collation?: CollationOptions
  skip?: number
  limit?: number
  includeHidden?: boolean
}

export type RowFindResult = {
  toArray(): Promise<WithId<Document>[]>
}

export type RowInsertOneResult = {
  insertedId: ObjectId
}

export type RowInsertManyResult = {
  insertedCount: number
  insertedIds: Record<number, ObjectId>
}

export type RowUpdateResult = {
  matchedCount: number
  modifiedCount: number
  upsertedCount: number
  upsertedId: ObjectId | null
}

export type RowDeleteResult = {
  deletedCount: number
}

export type RowBulkWriteResult = {
  insertedCount: number
  matchedCount: number
  modifiedCount: number
  upsertedCount: number
  deletedCount: number
}

export type RowUpdateOptions = {
  upsert?: boolean
}

export type RowFindOneAndUpdateOptions = {
  upsert?: boolean
  projection?: Document
  includeHidden?: boolean
}

export type RowBulkWriteOptions = {
  ordered?: boolean
}

/**
 * The `bulkWrite` operation, in the shape consumers already build.
 * `replaceOne` is left out of the contract: no consumer uses it and
 * Postgres would not honor it with the same semantics (whole replacement of a
 * row with children) — keeping it in the type would promise what one driver does not
 * deliver (LSP).
 */
export type RowBulkOperation = Exclude<
  AnyBulkWriteOperation<Document>,
  { replaceOne: unknown }
>

/**
 * The contract of a low-code table collection — what every consumer
 * of `RowStore.collection()` calls, and nothing beyond that.
 *
 * The grammar is that of `QueryFilter`/`UpdateOperators` (`shared/src/records/row.ts`):
 * path -> value or operator (`$in`, `$ne`, `$regex`, `$and`...). It was already
 * the domain type that RowQueryService, the access guard and the plugins
 * produce, so it is the natural boundary between who writes the query and who
 * runs it. The Mongo driver passes it to `mongodb`; the Postgres driver translates it
 * to SQL over typed columns. An operator outside the supported grammar
 * **throws** on both — it is never silently ignored.
 *
 * The result types are the subsets of the `mongodb` driver ones that the
 * consumers read (`modifiedCount`, `insertedId`...). `WithId<Document>` and
 * `ObjectId` remain the vocabulary: the `_id` of a row is the 24-char hex on both
 * databases, and whoever reads it does `String(doc._id)`.
 */
export abstract class RowCollection {
  abstract readonly definition: AnyModelDefinition

  // ── Read ─────────────────────────────────────────────

  abstract find(filter?: Document, options?: RowFindOptions): RowFindResult

  abstract findOne(
    filter?: Document,
    options?: RowFindOptions,
  ): Promise<WithId<Document> | null>

  abstract countDocuments(filter?: Document): Promise<number>

  abstract distinct(key: string, filter?: Document): Promise<unknown[]>

  // ── Write ─────────────────────────────────────────────

  abstract insertOne(doc: Document): Promise<RowInsertOneResult>

  abstract insertMany(
    docs: Document[],
    options?: RowBulkWriteOptions,
  ): Promise<RowInsertManyResult>

  abstract updateOne(
    filter: Document,
    update: Document,
    options?: RowUpdateOptions,
  ): Promise<RowUpdateResult>

  abstract updateMany(
    filter: Document,
    update: Document,
    options?: RowUpdateOptions,
  ): Promise<RowUpdateResult>

  abstract deleteOne(filter: Document): Promise<RowDeleteResult>

  abstract deleteMany(filter?: Document): Promise<RowDeleteResult>

  abstract findOneAndUpdate(
    filter: Document,
    update: Document,
    options?: RowFindOneAndUpdateOptions,
  ): Promise<WithId<Document> | null>

  abstract findOneAndDelete(filter: Document): Promise<WithId<Document> | null>

  abstract bulkWrite(
    operations: RowBulkOperation[],
    options?: RowBulkWriteOptions,
  ): Promise<RowBulkWriteResult>

  // ── Preparo ─────────────────────────────────────────────

  /** The document as `insertOne` would store it: defaults, cast, timestamps. */
  abstract prepare(doc: Document): Document

  /** The document as a replacement would store it: `strict` and cast, no stamp. */
  abstract prepareReplacement(doc: Document): Document
}
