import { UNSAFE_PATH_REGEX } from '@lowcodejs/shared'
import type {
  Either,
  Field,
  FieldGroupItem,
  FieldValue,
  Merge,
  Optional,
  QueryFilter,
  QueryValue,
  RelationshipDefinition,
  Row,
  RowCollectionDocument,
  RowWriteDocument,
  Table,
  UpdateOperators,
} from '@lowcodejs/shared'

import type { InvalidRawDocumentKey } from '#core/write-refusal'
import type { RowHooks } from '#repositories/shared/row-store'

export type { RowHooks, RowSaveHook } from '#repositories/shared/row-store'

/** The table as its rows need it: `_schema`, `slug`, groups and methods. */
export type RowTable = Optional<
  Table,
  '_id' | 'createdAt' | 'updatedAt' | 'trashed' | 'trashedAt'
>

/** A batch of rows of a table, by ids. */
export type RowBatch = {
  readonly table: RowTable
  readonly ids: string[]
  /**
   * Contributor guest ("apenas a sua"): scopes the batch to the records
   * created by this user. Absent = no owner scope.
   */
  readonly creatorId?: string
}

/** The four audit fields of a row, as stored. */
export type RowAudit = {
  readonly creator: unknown
  readonly updater: unknown
  readonly createdAt: unknown
  readonly updatedAt: unknown
}

/** The order of a read: path -> 1 (ascending) or -1. */
export type RowSort = Readonly<Record<string, 1 | -1>>

/** An assembled row: with the links, the refs and the `_schema` defaults. */
export type RowFindCriteria = {
  readonly filter: QueryFilter
  /**
   * By default only the live row (`trashedAt: null`). Whoever operates on the
   * trash (send, restore, delete for good, bulk guard) passes `true`.
   */
  readonly includeTrashed?: boolean
  /** `false`: no links or refs, only the row with the defaults. */
  readonly populate?: boolean
}

/** A page of assembled rows. */
export type RowListCriteria = {
  /** The whole filter, with the caller's trash cut. */
  readonly filter: QueryFilter
  readonly sort?: RowSort
  readonly skip?: number
  readonly limit?: number
  /**
   * Projection: only these fields (plus the natives) are read, populated and
   * returned. The absent key is the "did not come" signal, so the projected
   * read does not apply the defaults. Absent = all fields.
   */
  readonly fields?: Field[]
}

/** Rows as stored, without link, ref or default (`_id` as text). */
export type RowPlainCriteria = {
  readonly filter: QueryFilter
  readonly sort?: RowSort
  readonly skip?: number
  readonly limit?: number
}

/** New position (1-based) of a row within its list. */
export type RowReorderItem = {
  readonly _id: string
  readonly order: number
}

export type RowReorderPayload = {
  readonly table: RowTable
  /** Order field to write (TEXT_SHORT/INTEGER managed by the kanban). */
  readonly fieldSlug: string
  readonly items: RowReorderItem[]
  /** Contributor guest: only reorders the rows they created. */
  readonly creatorId?: string
}

/**
 * Batch column transfer, in the Kanban. `listValue` is the raw value of the
 * dropdown (`[opcao]` or `[]`); `order` is the final position, `null` when the
 * board has not created the order field yet.
 */
export type RowMoveListItem = {
  readonly _id: string
  readonly order: number | null
}

export type RowMoveListPayload = {
  readonly table: RowTable
  /** Dropdown field that defines the columns. */
  readonly listFieldSlug: string
  readonly listValue: string[]
  /** Order field, or `null` if the board does not have one yet. */
  readonly orderFieldSlug: string | null
  readonly items: RowMoveListItem[]
  /** Contributor guest: only moves the rows they created. */
  readonly creatorId?: string
}

export type RowGroupItemPayload = {
  readonly table: RowTable
  readonly rowId: string
  readonly groupFieldSlug: string
}

export type RowGroupItemAdd = Merge<
  RowGroupItemPayload,
  { data: FieldGroupItem }
>

export type RowGroupItemUpdate = Merge<
  RowGroupItemPayload,
  { itemId: string; data: FieldGroupItem }
>

export type RowGroupItemDelete = Merge<RowGroupItemPayload, { itemId: string }>

/** The text the shareable slug of a row comes from. */
export type RowSlugSource = {
  readonly id: string
  readonly value: unknown
}

/** The shareable slug of a row (`null` clears). */
export type RowSlug = {
  readonly id: string
  readonly slug: string | null
}

/** A batch of the installation import, by each row's origin. */
export type RowSourceImport = {
  readonly connectionId: string
  /** The source collection, stamped in `_source`. */
  readonly collection: string
  /** Who imports: `creator` on the new row, `updater` on all. */
  readonly userId: string
  readonly items: ReadonlyArray<{
    readonly sourceId: string
    readonly values: RowCollectionDocument
  }>
}

/** A row with a value in the field: its id and the stored value. */
export type RowFieldValue = {
  readonly id: string
  readonly value: unknown
}

/**
 * The rows of the dynamic tables and their space in the database the installation
 * chose (`DATA_DRIVER`, decision #7): a collection on Mongo, an SQL table with
 * children and pivots on Postgres (`domain.md` §5).
 *
 * The "assembled" read hydrates the links of RELATIONSHIP fields (N:N links
 * and children FK), loads the refs (user, file, the row on the other side)
 * and applies the `_schema` defaults; the "raw" read returns the document as
 * stored.
 *
 * Every lifecycle method is idempotent: opening an already open table only
 * syncs what changed; deleting what does not exist does not fail.
 *
 * Values cross the contract in the `dynamic/field` vocabulary of `shared/`
 * (`architecture.md` §10): a cell is `FieldValue['value']`, a group item is
 * `FieldGroupItem`, and the write document (`RowWriteDocument`) is that value per
 * slug plus the native dates the server stamps. The field type is the tag: the
 * driver converts by the `_schema` lookup (`FIELD_TYPE_MAPPER`, `ModelCast`,
 * `PostgresColumnMap`). The assembled read returns the shared `Row`, which
 * carries the populated refs (file, user, related row) a payload value does not.
 */
export abstract class RowRepository {
  /**
   * The raw document key that is not a field path, or `null`.
   *
   * `insertRaw` builds the document from an uploaded package (table
   * import) or from the raw read of another collection (clone). `.` nests and `$`
   * opens an operator: a key with either of them writes a nested path or an invalid
   * path, and it is never again possible to write to the field by its name. The
   * row `strict` drops an unknown path, but `strict` is an option of the
   * definition, not a security mechanism: the guard stays at the door.
   */
  static unsafeRawDocumentKey(row: RowWriteDocument): string | null {
    return Object.keys(row).find((key) => UNSAFE_PATH_REGEX.test(key)) ?? null
  }

  /**
   * Ensures the table/collection with the shape `_schema` asks for (columns,
   * indexes, foreign keys and group children, where the database has them).
   * Whoever just wrote `_schema` passes the **post-update** table: the
   * cache signature comes from its `updatedAt`.
   */
  abstract sync(table: RowTable): Promise<void>

  /**
   * Counter of schema changes observed in this process. Whoever caches something
   * derived from the schema of SEVERAL tables includes this value in the key: the
   * root table `updatedAt` does not bump when a related table changes.
   */
  abstract schemaEpoch(): number

  /** Forgets the compiled store of a table (collection deleted or renamed). */
  abstract invalidate(tableId: string): void

  /** Forgets all compiled stores (the maintenance `dropAll`). */
  abstract invalidateAll(): void

  /** Drops the table/collection and what depends on it (children, pivots). */
  abstract drop(slug: string): Promise<void>

  /** The table slug changed: the table/collection follows along. */
  abstract rename(oldSlug: string, newSlug: string): Promise<void>

  /**
   * A field slug changed: the stored records follow along. With
   * `group`, it is a field **inside** the group; without, it is a root field — or the
   * group itself.
   */
  abstract renameField(
    table: RowTable,
    oldSlug: string,
    newSlug: string,
    group?: string,
  ): Promise<void>

  /**
   * Ensures the space of an environment (database on Mongo, schema on Postgres).
   * Mongo creates the database on write; Postgres requires the schema first.
   */
  abstract ensureDatabase(dataDatabase: string): Promise<void>

  /**
   * Ensures the storage of the N:N links of a definition: on Postgres, the
   * pivot table with both foreign keys; on Mongo, nothing — the links
   * live in the system `relationship-links` collection.
   */
  abstract ensurePivot(definition: RelationshipDefinition): Promise<void>

  /** The inverse of `ensurePivot`, when deleting the definition. */
  abstract dropPivot(definition: RelationshipDefinition): Promise<void>

  /**
   * The partial index of the installation import
   * (`_source.connectionId + _source.sourceId`, unique where `sourceId` exists).
   */
  abstract ensureSourceIndex(table: RowTable): Promise<void>

  /** Deletes **all** tables of the current environment. Maintenance and tests. */
  abstract dropAll(): Promise<void>

  // ── Assembled read ─────────────────────────────────────

  abstract findOne(
    table: RowTable,
    criteria: RowFindCriteria,
  ): Promise<Row | null>

  abstract findMany(table: RowTable, criteria: RowListCriteria): Promise<Row[]>

  /**
   * The live rows of the ids, without link or ref: a cheap read for whoever only
   * needs the scalars (evaluating the guard before reordering).
   */
  abstract findLiveByIds(table: RowTable, ids: string[]): Promise<Row[]>

  /**
   * The live rows where any of the `fieldSlugs` equals any of the `values`
   * (exact match), without link or ref: the CSV label resolution.
   */
  abstract findByFieldValues(
    table: RowTable,
    fieldSlugs: string[],
    values: string[],
  ): Promise<Row[]>

  // ── Assembled write ─────────────────────────────────────

  /**
   * Writes the row and its links in a unit of work (the cardinality
   * refusal undoes the row), runs `afterSave` after the commit and
   * returns the assembled row. `beforeSave: false` for whoever already ran the script.
   */
  abstract create(
    table: RowTable,
    data: RowWriteDocument,
    options: { readonly hooks: RowHooks; readonly beforeSave: boolean },
  ): Promise<Row>

  /**
   * `$set` of the fields and reconciliation of the links, in the same unit of
   * work; `_id`, `createdAt` and `updatedAt` of the payload are ignored. With
   * `hooks`, runs `afterSave` (only the route edit asks). `null` when the
   * row does not exist.
   */
  abstract update(
    table: RowTable,
    id: string,
    data: RowWriteDocument,
    options?: { readonly hooks?: RowHooks },
  ): Promise<Row | null>

  /**
   * Atomic update of a single field (reaction, rating), without revalidating the row.
   * `null` when the row does not exist.
   */
  abstract setField(
    table: RowTable,
    id: string,
    slug: string,
    value: FieldValue['value'],
  ): Promise<Row | null>

  /** The atomic update the forum uses. `null` when nothing matched. */
  abstract findOneAndUpdate(
    table: RowTable,
    filter: QueryFilter,
    update: UpdateOperators,
  ): Promise<Row | null>

  /**
   * New item in a FIELD_GROUP. Creating, editing and deleting an item reads the array, changes it and
   * writes the whole array: the three writes of a row are queued, and
   * `afterSave` runs outside the transaction.
   */
  abstract addGroupItem(payload: RowGroupItemAdd, hooks: RowHooks): Promise<Row>

  abstract updateGroupItem(
    payload: RowGroupItemUpdate,
    hooks: RowHooks,
  ): Promise<Row>

  /** `false` when the row or the item does not exist. */
  abstract deleteGroupItem(
    payload: RowGroupItemDelete,
    hooks: RowHooks,
  ): Promise<boolean>

  // ── Raw write ────────────────────────────────────────

  /** `$set` on all rows of the filter (field path only). */
  abstract updateMany(
    table: RowTable,
    filter: QueryFilter,
    set: QueryFilter,
  ): Promise<number>

  abstract deleteOne(table: RowTable, id: string): Promise<boolean>

  /**
   * The position of several rows in a single batch: only the order field, without
   * populating, validating, running a script or notifying. Returns how many changed.
   */
  abstract reorder(payload: RowReorderPayload): Promise<number>

  /**
   * The column of several rows in a single batch, with the list field and the
   * order one. Does not run `beforeSave` (feature decision: transferring a column
   * of 40 cards is not communicating 40 changes).
   */
  abstract moveList(payload: RowMoveListPayload): Promise<number>

  /** Writes a field of a row, without script or return. */
  abstract setFieldValue(
    table: RowTable,
    id: string,
    slug: string,
    value: FieldValue['value'],
  ): Promise<void>

  /**
   * Inserts a raw document, preserving what came from the package (import,
   * clone): no guard, mask, validation or script. A key with `.` or `$`
   * comes back as `left`, without touching the collection.
   */
  abstract insertRaw(
    table: RowTable,
    row: RowWriteDocument,
    creator?: string,
  ): Promise<Either<InvalidRawDocumentKey, Row>>

  /** Inserts several raw documents (test data); returns the ids. */
  abstract insertManyRaw(
    table: RowTable,
    rows: RowWriteDocument[],
  ): Promise<string[]>

  /**
   * Upsert of an installation import batch by the key
   * `_source.connectionId + _source.sourceId`. A row already in the target
   * with the same values leaves the batch (neither written nor counted). Returns
   * how many were created or changed.
   */
  abstract importFromSource(
    table: RowTable,
    batch: RowSourceImport,
  ): Promise<number>

  /**
   * Rewrites each row (trash included) with the `$set` that `rewrite` returns;
   * `null` leaves the row as is. In batches by `_id`. Returns how many
   * changed. Data migrations use it.
   */
  abstract rewriteRows(
    table: RowTable,
    rewrite: (
      row: RowWriteDocument,
    ) => Readonly<Record<string, unknown>> | null,
  ): Promise<number>

  // ── Raw read ────────────────────────────────────────

  abstract findPlain(
    table: RowTable,
    criteria: RowPlainCriteria,
  ): Promise<Row[]>

  /**
   * All live rows, raw. `filter` (the actor cut) narrows in the
   * same query; `linkFields` hydrates the links of those fields.
   */
  abstract findAllRaw(
    table: RowTable,
    options?: {
      readonly filter?: QueryFilter
      readonly linkFields?: Field[]
    },
  ): Promise<RowWriteDocument[]>

  /** The `paths` of a row (trash included), or `null` if it does not exist. */
  abstract findFieldsById(
    table: RowTable,
    id: string,
    paths: string[],
  ): Promise<RowWriteDocument | null>

  /** The distinct values of the field in the rows of the filter. */
  abstract distinctValues(
    table: RowTable,
    slug: string,
    filter: QueryFilter,
  ): Promise<unknown[]>

  /** How many rows the whole filter (with the trash cut) reaches. */
  abstract count(table: RowTable, filter: QueryFilter): Promise<number>

  /**
   * How many rows have `slug` exactly equal to `value` (exact match, field
   * uniqueness; the FK of a relationship). Only live ones, unless
   * `includeTrashed`; `excludeId` removes the row itself.
   */
  abstract countByValue(
    table: RowTable,
    slug: string,
    value: QueryValue,
    options?: {
      readonly excludeId?: string | null
      readonly includeTrashed?: boolean
    },
  ): Promise<number>

  /** The ids of the rows (trash included) with `slug` equal to `value`, paginated. */
  abstract idsByValue(
    table: RowTable,
    slug: string,
    value: string,
    page: { readonly skip: number; readonly limit: number },
  ): Promise<string[]>

  /** The live rows with `slug` filled, minus `excludeId`. */
  abstract filledValues(
    table: RowTable,
    slug: string,
    excludeId?: string,
  ): Promise<RowFieldValue[]>

  /** The list (array) paths of the table compiled store. */
  abstract listPaths(table: RowTable): Promise<Set<string>>

  // ── Slug compartilhavel ─────────────────────────────────

  /** The `sharedRowSlug` values already used, minus that of row `excludeId`. */
  abstract rowSlugs(table: RowTable, excludeId?: string): Promise<string[]>

  /**
   * Where the slug of each row comes from. `pending`: only the live ones without a slug and with the
   * field filled; without it, all (trash included — the slug is unique in the whole
   * collection), with the field or only the id when `fieldSlug` is `null`.
   */
  abstract slugSources(
    table: RowTable,
    fieldSlug: string | null,
    options: { readonly pending: boolean },
  ): Promise<RowSlugSource[]>

  /**
   * Writes the slugs. `onlyEmpty`: only where there is no slug yet (a link in circulation
   * does not change); without it, in batch, overwriting.
   */
  abstract setSlugs(
    table: RowTable,
    slugs: RowSlug[],
    options: { readonly onlyEmpty: boolean },
  ): Promise<void>

  // ── Link ─────────────────────────────────────────────

  /**
   * The link filter of a RELATIONSHIP field: `null` on OWNS_FK (the
   * caller filters the FK of the row itself), `{ _id: { $in } }` on REVERSE and
   * on PIVOT.
   */
  abstract linkFilter(
    field: Field,
    otherIds: string[],
  ): Promise<QueryFilter | null>

  /**
   * The "Vazio" filter of a RELATIONSHIP field (rows without a link): `null`
   * on OWNS_FK (the caller filters the empty FK of the row itself),
   * `{ _id: { $nin } }` of the linked rows on REVERSE and on PIVOT.
   */
  abstract emptyLinkFilter(field: Field): Promise<QueryFilter | null>

  // ── Trash ─────────────────────────────────────────────

  /** Sends the live rows of the batch to the trash. Returns how many went. */
  abstract bulkTrash(batch: RowBatch): Promise<number>

  /** Removes from the trash the rows of the batch that are in it. Returns how many. */
  abstract bulkRestore(batch: RowBatch): Promise<number>

  /** The ids of the batch that are in the trash: only those can be deleted. */
  abstract deletableIds(batch: RowBatch): Promise<string[]>

  /** Deletes for good the rows of the batch that are in the trash. Returns how many. */
  abstract bulkDelete(batch: RowBatch): Promise<number>

  /** Empties the table trash (only the creator's, with `creatorId`). */
  abstract emptyTrash(table: RowTable, creatorId?: string): Promise<number>

  // ── One field across all rows ─────────────────────────

  /**
   * Removes the `ids` (categories) from the `fieldSlug` array of every row that has them,
   * without deleting the row. Returns how many changed.
   */
  abstract pullValues(
    table: RowTable,
    fieldSlug: string,
    ids: string[],
  ): Promise<number>

  /**
   * Deletes the `fieldSlug` field from all rows: the key ceases to exist
   * (on Postgres, the `NULL` column disappears from the read row). Returns how many changed.
   */
  abstract clearField(table: RowTable, fieldSlug: string): Promise<number>

  /**
   * Clears (`null`) the `fieldSlug` field in the rows whose value is `value`: the
   * SET_NULL of an FK relationship. Returns how many changed.
   */
  abstract clearFieldValue(
    table: RowTable,
    fieldSlug: string,
    value: string,
  ): Promise<number>

  // ── Reads without hydrating ───────────────────────────────

  /**
   * The values of the `slug` field in the rows outside the trash (with
   * `includeTrashed`, in all). Group field (`group`): the value of each item
   * of each row.
   */
  abstract fieldValues(
    table: RowTable,
    slug: string,
    options?: { readonly group?: string; readonly includeTrashed?: boolean },
  ): Promise<unknown[]>

  /**
   * How many rows cite `value` in any of the `paths` (field path, or
   * `grupo.campo`). A path the compiled store does not know is ignored: the
   * stored `_schema` may be ahead of the store.
   */
  abstract countReferences(
    table: RowTable,
    paths: string[],
    value: string,
  ): Promise<number>

  /** How many live rows (outside the trash) the table has. */
  abstract countLive(table: RowTable): Promise<number>

  /** The audit fields of a row, or `null` if it does not exist. */
  abstract findAudit(table: RowTable, id: string): Promise<RowAudit | null>
}
