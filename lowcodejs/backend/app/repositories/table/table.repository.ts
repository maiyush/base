import { type TABLE_TYPE } from '@lowcodejs/shared'
import type {
  Table as TableRecord,
  TableMethod,
  TableModelPayload,
  ValueOf,
} from '@lowcodejs/shared'
import type { Document } from 'mongodb'

import type {
  Table,
  TableFieldAttachment,
  TableFieldLayout,
} from '#domain/table/table.entity'

export type TableSortDirection = 'asc' | 'desc'

/** The filter of the table listing and its CSV export. */
export type TableListCriteria = {
  readonly trashed: boolean
  readonly type?: ValueOf<typeof TABLE_TYPE>
  /** Only these tables (the visibility cut of the listing). */
  readonly ids?: ReadonlyArray<string>
  readonly owners?: ReadonlyArray<string>
  /** Matches the name, accent-insensitive. */
  readonly search?: string
}

/** A page of the listing, sorted by stored paths (`owner.name` included). */
export type TablePageCriteria = {
  readonly criteria: TableListCriteria
  readonly sort: Readonly<Record<string, TableSortDirection>>
  readonly skip: number
  readonly limit: number
}

/**
 * The tables of the current workspace (`domain.md` §5): the registry of each
 * data collection, not its rows. Writing paths of the registry take the
 * `Table` entity; the detail and the listings return the response shape
 * (`TableRecord`, with fields, groups, logo and owner loaded) straight from the
 * query. The field paths (`attachField`, `writeFieldLayout`...) write what the
 * `Table` entity computes (`fieldAttachment`, `fieldReplacement`...), by intention. "Active" leaves the trash out.
 */
export abstract class TableRepository {
  /** A fresh id for `Table.create`. */
  abstract nextId(): string

  // ── Registry (entity) ─────────────────────────────────────

  /** The table of the slug, trash included. */
  abstract findBySlug(slug: string): Promise<Table | null>

  abstract findActiveBySlug(slug: string): Promise<Table | null>

  abstract findTrashedBySlug(slug: string): Promise<Table | null>

  /** The live tables among `ids`, in stored order. */
  abstract findActiveByIds(ids: ReadonlyArray<string>): Promise<Table[]>

  /** The trashed tables among `ids`, in stored order. */
  abstract findTrashedByIds(ids: ReadonlyArray<string>): Promise<Table[]>

  /** Does a table hold the slug, trash included? */
  abstract slugInUse(slug: string): Promise<boolean>

  /** Does a live table hold the slug? */
  abstract activeSlugTaken(slug: string): Promise<boolean>

  /** Every slug that starts with `prefix` (a literal), trash included. */
  abstract slugsStartingWith(prefix: string): Promise<string[]>

  /**
   * Another table of the plane (trash included) whose slug resolves to the
   * same Postgres identifier as `slug`. A slug over 63 bytes keeps only a
   * 48-bit hash suffix (`pgName`), and the identifier is the only physical
   * identity of the table: a crafted slug landed on another table's rows. Only
   * long slugs can collide; `exceptId` is the table being renamed.
   */
  abstract physicalNameTaken(slug: string, exceptId?: string): Promise<boolean>

  /**
   * Inserts a new table and returns it as a read brings it. Every path that
   * creates a table (route, schema import, file import, clone, template,
   * package and installation import) ends here: a slug whose Postgres
   * identifier is another table's is refused (`WriteRefusalError`) before the
   * document exists. It takes the opening (`Table.opening`), and not the
   * entity: the new table comes with its fields, `_schema` and orders already in.
   */
  abstract open(opening: TableModelPayload): Promise<TableRecord>

  /**
   * Writes the registry state of the table (name, slug, layout, access,
   * trash; the groups only when an edit reordered them) and returns it as a
   * read brings it, or `null` when the document is gone.
   */
  abstract save(table: Table): Promise<TableRecord | null>

  /** Sends the live tables among `ids` to the trash; how many went. */
  abstract trash(ids: ReadonlyArray<string>, at: Date): Promise<number>

  /** Brings the trashed tables among `ids` back; how many came. */
  abstract restore(ids: ReadonlyArray<string>): Promise<number>

  /** Deletes the document for good (the purge removes fields and rows first). */
  abstract delete(id: string): Promise<void>

  // ── Fields, schema and groups (by intention) ──────────────

  abstract attachField(
    tableId: string,
    attachment: TableFieldAttachment,
  ): Promise<TableRecord | null>

  /** The field leaves `fields`, the four orders and the `_schema`. */
  abstract detachField(
    tableId: string,
    field: { readonly id: string; readonly slug: string },
  ): Promise<TableRecord | null>

  abstract writeFieldLayout(
    tableId: string,
    layout: TableFieldLayout,
  ): Promise<TableRecord | null>

  /** The code of one script of the table. */
  abstract writeMethodCode(
    tableId: string,
    method: keyof TableMethod,
    code: string | null,
  ): Promise<TableRecord | null>

  // ── Reads (response shape) ────────────────────────────────

  /** The table as the detail shows it, trash included. */
  abstract detail(id: string): Promise<TableRecord | null>

  abstract activeDetail(id: string): Promise<TableRecord | null>

  /**
   * The table of the slug, trash included: the `TableAccessMiddleware`
   * resolves so on purpose, a trashed table still goes through the access
   * check.
   */
  abstract detailBySlug(slug: string): Promise<TableRecord | null>

  abstract activeDetailBySlug(slug: string): Promise<TableRecord | null>

  /** The trashed table of the slug. */
  abstract trashedDetailBySlug(slug: string): Promise<TableRecord | null>

  /** The slug of the table, trash included. */
  abstract slugOf(id: string): Promise<string | null>

  /** Every live table, in stored order. */
  abstract listActive(): Promise<TableRecord[]>

  /** Every live table, newest first. */
  abstract listActiveNewestFirst(): Promise<TableRecord[]>

  /**
   * The live (or trashed) tables of a type, in stored order. `TABLE` brings
   * only the top level ones: `FIELD_GROUP` is a subtable and travels inside
   * its owner.
   */
  abstract listOfType(
    type: ValueOf<typeof TABLE_TYPE>,
    trashed: boolean,
  ): Promise<TableRecord[]>

  /** The trashed tables of a type, newest first. */
  abstract listTrashedNewestFirst(
    type: ValueOf<typeof TABLE_TYPE>,
  ): Promise<TableRecord[]>

  /** The live tables whose fields include one of `fieldIds`. */
  abstract listActiveHoldingFields(
    fieldIds: ReadonlyArray<string>,
  ): Promise<TableRecord[]>

  /**
   * The tables of `refs` — each ref is the id or the slug —, trash included:
   * the audit history labels the table a log names, and a table log keeps now
   * the id, now the route slug.
   */
  abstract findManyByRefs(refs: ReadonlyArray<string>): Promise<TableRecord[]>

  /**
   * Which of `ids` still exist in the current workspace, **trash included**
   * (a trashed table comes back). An id out of format does not exist.
   */
  abstract existingIds(ids: ReadonlyArray<string>): Promise<Set<string>>

  /** Name by id, trash included. */
  abstract namesByIds(ids: ReadonlyArray<string>): Promise<Map<string, string>>

  /** Does the user own a live table, in any workspace? */
  abstract ownsActiveTables(userId: string): Promise<boolean>

  abstract pageMatching(page: TablePageCriteria): Promise<TableRecord[]>

  abstract countMatching(criteria: TableListCriteria): Promise<number>

  /**
   * Replaces the table ids in the list at `key` of the document by the stored
   * table, loaded as a read brings it; an id without a table stays an id. The
   * `MODEL_CLONE_TABLES` of a Setting point at template tables this way.
   */
  abstract loadInto(holder: Document, key: string): Promise<void>
}
