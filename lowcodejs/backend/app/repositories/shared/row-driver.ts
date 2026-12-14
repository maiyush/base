import type {
  RelationshipDefinition,
  Table,
  Merge,
  Optional,
} from '@lowcodejs/shared'

import type { RowStore, RowStoreInput } from '#repositories/shared/row-store'

/** The table as the store needs it: `_schema`, `slug`, groups and methods. */
export type BuildTable = Optional<
  Table,
  '_id' | 'createdAt' | 'updatedAt' | 'trashed' | 'trashedAt'
>

/** What the driver receives to open the store of a table. */
export type RowDriverOpenInput = Merge<
  RowStoreInput,
  {
    /** The whole table: Postgres reads `fields` (format, validations, relations) to type the column. */
    readonly table: BuildTable
  }
>

/**
 * The dynamic data database driver: what the rows repository asks of
 * whoever stores the rows, and nothing else.
 *
 * There are two implementations, one per database (`row-store-mongo.base.ts`,
 * `row-store-postgres.base.ts`), chosen by the repository according to the
 * installation `DATA_DRIVER`. Persistence mechanics (`backend-fastify.md`
 * §4): not injectable, and only `repositories/` knows it.
 *
 * Every lifecycle method is idempotent: `open` on an already open table
 * only syncs what changed; `drop` of what does not exist does not fail.
 */
export abstract class RowDriver {
  /**
   * Ensures the table/collection with the requested shape (columns, indexes, foreign
   * keys and group child tables, where the database has them) and returns the
   * store. It is the only way to get a `RowStore`.
   */
  abstract open(input: RowDriverOpenInput): Promise<RowStore>

  /** Drops the table/collection and what depends on it (children, pivots). */
  abstract drop(slug: string): Promise<void>

  /** The table slug changed: the table/collection follows along. */
  abstract rename(oldSlug: string, newSlug: string): Promise<void>

  /**
   * A field slug changed: the stored documents follow along. With
   * `group`, it is a field **inside** the group (the subdocument item / the
   * child table column); without, it is a root field — or the group itself.
   */
  abstract renameField(
    store: RowStore,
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
   * Reimporting becomes an upsert by that key. Partial because the target may have
   * hand-made records, without `_source`, which must not collide with each other.
   */
  abstract ensureSourceIndex(store: RowStore): Promise<void>

  /** Deletes **all** tables of the current environment. Maintenance and tests. */
  abstract dropAll(): Promise<void>
}
