import type { Merge, RelationshipDefinition } from '@lowcodejs/shared'
import type { Pool } from 'pg'

import { logger } from '#core/logger'
import { PgIdentifier } from '#core/pg-identifier'
import { TransactionContext } from '#core/transaction-context'
import type { Queryable } from '#core/transaction-context'
import { WRITE_REFUSAL, WriteRefusalError } from '#core/write-refusal'
import type { FieldRepository } from '#repositories/field/field.repository'
import { TransactionScope } from '#repositories/shared/data-transaction'
import { Database } from '#repositories/shared/database'
import { PostgresSql } from '#repositories/shared/postgres'
import type {
  ColumnSpec,
  PgColumnType,
  TableShape,
} from '#repositories/shared/postgres-column-map'
import { PostgresColumnMap } from '#repositories/shared/postgres-column-map'
import {
  PostgresDdl,
  COLUMN_OBJECT_SUFFIXES,
} from '#repositories/shared/postgres-ddl'
import { PostgresRowCollection } from '#repositories/shared/postgres-row-collection'
import { PostgresSqlTranslator } from '#repositories/shared/postgres-sql-translator'
import type { RowCollection } from '#repositories/shared/row-collection'
import type { RowDriverOpenInput } from '#repositories/shared/row-driver'
import { RowDriver } from '#repositories/shared/row-driver'
import { RowStore, ROW_NATIVE_SPECS } from '#repositories/shared/row-store'
import type { RowStoreInput } from '#repositories/shared/row-store'

/** `udt_name` of `information_schema` -> the type `postgres-column-map` speaks. */
const TYPE_BY_UDT: Record<string, PgColumnType> = {
  text: 'text',
  varchar: 'text',
  int8: 'bigint',
  int4: 'bigint',
  numeric: 'numeric',
  float8: 'numeric',
  bool: 'boolean',
  timestamptz: 'timestamptz',
  timestamp: 'timestamptz',
  jsonb: 'jsonb',
  json: 'jsonb',
  _text: 'text[]',
  _varchar: 'text[]',
  _numeric: 'numeric[]',
  _bool: 'boolean[]',
  _timestamptz: 'timestamptz[]',
}

/** `confdeltype` of `pg_constraint` -> the action `postgres-column-map` speaks. */
const ON_DELETE_BY_CODE: Record<string, string> = {
  c: 'CASCADE',
  n: 'SET NULL',
  r: 'RESTRICT',
  a: 'NO ACTION',
}

export type PostgresRowStoreInput = Merge<
  RowStoreInput,
  {
    pool: Pool
    /** The schema of the current plan, resolved on every access. */
    schema: () => string
    shape: TableShape
    /** The driver translator and column map, which the collection speaks. */
    translator: PostgresSqlTranslator
    columnMap: PostgresColumnMap
  }
>

/** The `RowStore` over Postgres: the relational shape and the collection that speaks it. */
export class PostgresRowStore extends RowStore {
  readonly shape: TableShape
  private readonly rows: PostgresRowCollection

  constructor(input: PostgresRowStoreInput) {
    super(input)
    this.shape = input.shape
    this.rows = new PostgresRowCollection({
      pool: input.pool,
      schema: input.schema,
      definition: this.definition,
      shape: input.shape,
      translator: input.translator,
      columnMap: input.columnMap,
    })
  }

  collection(): RowCollection {
    return this.rows
  }
}

/**
 * The Postgres driver: one schema per environment (`workspace.dataDatabase`), one
 * SQL table per `table.slug` with a typed column per field, a child table per
 * group and a pivot per N:N relationship.
 */
export class PostgresRowDriver extends RowDriver {
  private readonly ddl = new PostgresDdl()
  private readonly columnMap = new PostgresColumnMap()
  private readonly translator = new PostgresSqlTranslator(this.columnMap)

  constructor(private readonly fields: FieldRepository) {
    super()
  }

  /** The schema of the current plan: the same name as the environment Mongo database. */
  private schema(): string {
    return PostgresSql.currentDataSchema()
  }

  private pool(): Pool {
    return Database.requirePostgres()
  }

  /**
   * DDL and catalog queries run on the client of the current transaction when
   * there is one: `open()` of an FK target table, called after writing to the
   * source inside the same `UnitOfWork.run`, hung waiting for the lock
   * the request itself held. On Postgres DDL is transactional, so
   * the `ALTER` is also undone if the request fails.
   */
  private executor(): Queryable {
    return TransactionScope.queryableOf(this.pool())
  }

  private async exec(sql: string, values: unknown[] = []): Promise<void> {
    await PostgresSql.pgRows(this.executor(), sql, values)
  }

  private query<R extends Record<string, unknown>>(
    sql: string,
    values: unknown[] = [],
  ): Promise<R[]> {
    return PostgresSql.pgRows<R>(this.executor(), sql, values)
  }

  // ── open ────────────────────────────────────────────────

  async open(input: RowDriverOpenInput): Promise<RowStore> {
    const pool = this.pool()
    // The full row shape: the natives (`sharedRowSlug`, `creator`,
    // `draftAt`, `_source`...) plus the `_schema` — the same merge the
    // `RowStore` does for the cast.
    const shape = this.columnMap.tableShape({
      slug: input.slug,
      fields: { ...ROW_NATIVE_SPECS, ...input.fields },
      tableFields: input.table.fields,
      groups: input.table.groups,
    })

    await this.sync(shape)

    return new PostgresRowStore({
      id: input.id,
      slug: input.slug,
      fields: input.fields,
      pool,
      schema: (): string => this.schema(),
      shape,
      translator: this.translator,
      columnMap: this.columnMap,
    })
  }

  /**
   * Brings the table to the requested shape. Idempotent: it is called on every
   * store compilation (the facade cache avoids repeating within the
   * process). A column the shape stopped declaring **stays** — Mongo
   * also keeps the data of a removed field in the document.
   */
  private async sync(shape: TableShape): Promise<void> {
    const schema = this.schema()
    await this.serialized(schema, shape.table, () => this.apply(schema, shape))
  }

  /**
   * A table DDL runs one at a time, across processes: two replicas (or
   * two requests the facade in-flight cache did not see) opening the same
   * new table ran `CREATE TABLE IF NOT EXISTS` in parallel, and
   * Postgres answers 23505 in the catalog (`pg_type_typname_nsp_index`) or
   * 42P07 to the second — 409/500 on the first write. The advisory lock is
   * transactional: inside the request `UnitOfWork.run` it lives until
   * its commit; outside, in its own transaction wrapping only the DDL.
   */
  private async serialized(
    schema: string,
    table: string,
    ddl: () => Promise<void>,
  ): Promise<void> {
    const lock = `SELECT pg_advisory_xact_lock(hashtext($1))`
    const key = `${schema}.${table}`

    const current = TransactionContext.currentPgClient()
    if (current) {
      await this.exec(lock, [key])
      await ddl()
      return
    }

    // No `rollbackLog`: a failing ROLLBACK is an already dead connection, and
    // `release(err)` discards it.
    await TransactionScope.withPgTransaction(this.pool(), ddl, {
      before: (client) => client.query(lock, [key]),
    })
  }

  private async apply(schema: string, shape: TableShape): Promise<void> {
    await this.exec(this.ddl.createSchema(schema))
    await this.exec(this.ddl.createTable(schema, shape.table))
    // An FK the shape stopped asking for leaves **before** the columns: an OWNS_FK that
    // became a list changes the column to `text[]`, and `ALTER TYPE` with the
    // constraint alive failed with no data at all.
    await this.dropStaleForeignKeys(schema, shape.table, shape.columns)
    await this.syncColumns(schema, shape.table, shape.columns)

    for (const group of shape.groups) {
      await this.exec(this.ddl.createGroupTable(schema, shape.table, group))
      await this.exec(this.ddl.createGroupParentIndex(schema, group))
      await this.syncColumns(schema, group.table, group.columns)
    }

    for (const column of shape.columns) {
      if (!column.foreignKey) continue
      await this.syncForeignKey(schema, shape.table, column)
    }
  }

  /** The per-column indexes `syncColumns` creates, by name. */
  private expectedIndexes(table: string, columns: ColumnSpec[]): Set<string> {
    const names = new Set<string>()
    // The child table `_parent` index is not a `GroupShape` column,
    // but carries the same `__idx` suffix: without it here, `dropStaleIndexes`
    // deleted it right after `createGroupParentIndex` on every `open()`, and the
    // read of group items (`WHERE g."_parent" = t."_id"`) became a seq
    // scan on the child. For the root table the name does not exist and it does no harm.
    names.add(PostgresSql.constraintName(table, '_parent', 'idx'))
    for (const column of columns) {
      if (column.index)
        names.add(PostgresSql.constraintName(table, column.name, 'idx'))
      if (column.unique)
        names.add(PostgresSql.constraintName(table, column.name, 'puniq'))
      if (column.foreignKey?.unique)
        names.add(PostgresSql.constraintName(table, column.name, 'fk_uniq'))
    }
    return names
  }

  /** The table indexes with the suffixes `postgres-column-map` generates. */
  private async columnIndexes(
    schema: string,
    table: string,
  ): Promise<string[]> {
    const suffixes = COLUMN_OBJECT_SUFFIXES.map((suffix) => `__${suffix}`)
    return (await this.indexNames(schema, table)).filter((name) =>
      suffixes.some((suffix) => name.endsWith(suffix)),
    )
  }

  /**
   * An index the shape stopped asking for leaves. Without this, removing IS_UNIQUE from a
   * field kept the partial UNIQUE alive (undue 409), 1:1 -> 1:N kept
   * the `fk_uniq`, and removing `showInFilter` kept the btree/GIN.
   */
  private async dropStaleIndexes(
    schema: string,
    table: string,
    columns: ColumnSpec[],
  ): Promise<void> {
    const expected = this.expectedIndexes(table, columns)
    for (const name of await this.columnIndexes(schema, table)) {
      if (expected.has(name)) continue
      await this.exec(this.ddl.dropIndex(schema, name))
    }
  }

  private async dropStaleForeignKeys(
    schema: string,
    table: string,
    columns: ColumnSpec[],
  ): Promise<void> {
    const names = await this.foreignKeyNames(schema, table)
    const expected = new Set(
      columns
        .filter((column) => column.foreignKey)
        .map((column) =>
          PgIdentifier.fit(this.ddl.foreignKeyName(table, column.name)),
        ),
    )
    for (const conname of names) {
      if (expected.has(conname)) continue
      await this.exec(this.ddl.dropConstraint(schema, table, conname))
    }
  }

  /** The table indexes, by catalog name. */
  private async indexNames(schema: string, table: string): Promise<string[]> {
    const rows = await this.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE schemaname = $1 AND tablename = $2`,
      [PgIdentifier.fit(schema), PgIdentifier.fit(table)],
    )
    return rows.map((row) => row.indexname)
  }

  /** The table FKs, by catalog name. */
  private async foreignKeyNames(
    schema: string,
    table: string,
  ): Promise<string[]> {
    const rows = await this.query<{ conname: string }>(
      `SELECT conname FROM pg_constraint WHERE contype = 'f' AND conrelid = to_regclass($1)`,
      [PostgresSql.qualified(schema, table)],
    )
    return rows.map((row) => row.conname)
  }

  private async existingColumns(
    schema: string,
    table: string,
  ): Promise<Map<string, PgColumnType | null>> {
    // The catalog keeps the name as the DDL created it: by `pgName`, hashed
    // above 63 bytes — schema included.
    const rows = await this.query<{ column_name: string; udt_name: string }>(
      `SELECT column_name, udt_name FROM information_schema.columns ` +
        `WHERE table_schema = $1 AND table_name = $2`,
      [PgIdentifier.fit(schema), PgIdentifier.fit(table)],
    )
    const out = new Map<string, PgColumnType | null>()
    for (const row of rows)
      out.set(row.column_name, TYPE_BY_UDT[row.udt_name] ?? null)
    return out
  }

  private async syncColumns(
    schema: string,
    table: string,
    columns: ColumnSpec[],
  ): Promise<void> {
    const existing = await this.existingColumns(schema, table)

    // Columns first, indexes after: the partial UNIQUE references
    // `trashedAt`, and an index over a column yet to be created does not exist.
    for (const column of columns) {
      const current = existing.get(PgIdentifier.fit(column.name))
      if (current === undefined) {
        await this.exec(this.ddl.addColumn(schema, table, column))
      } else if (current !== null && current !== column.type) {
        await this.changeType(schema, table, column, current)
      }
    }

    for (const column of columns) {
      if (column.index)
        await this.exec(this.ddl.createIndex(schema, table, column))
      if (column.unique)
        await this.exec(
          this.ddl.createUniqueIndex(schema, table, column, {
            hasStatus: columns.some((other) => other.name === 'status'),
          }),
        )
      if (column.foreignKey?.unique)
        await this.exec(
          this.ddl.createForeignKeyUniqueIndex(schema, table, column),
        )
    }
    await this.dropStaleIndexes(schema, table, columns)
  }

  /**
   * The field type changed with stored data. `USING` converts what it can; what
   * does not convert makes Postgres refuse the whole ALTER, and the refusal
   * (`FIELD_TYPE_INCOMPATIBLE`, which the use-case translates) says so — the data
   * never disappears. Throws, does not return: it is the throw that undoes the serialized DDL.
   */
  private async changeType(
    schema: string,
    table: string,
    column: ColumnSpec,
    from: PgColumnType,
  ): Promise<void> {
    // The column index is of the old type: a list GIN (`text[]` with
    // filter) is not rebuilt over `text`, which has no GIN opclass, and the
    // whole ALTER failed -- the import with a relationship fell here when
    // the field became an FK. It leaves first; the `syncColumns` index loop recreates
    // the one for the new type right after.
    await this.exec(
      this.ddl.dropIndex(
        schema,
        PostgresSql.constraintName(table, column.name, 'idx'),
      ),
    )
    try {
      await this.executor().query(
        this.ddl.alterColumnType(schema, table, column.name, from, column.type),
      )
    } catch (error) {
      logger.error(
        { err: error },
        `[postgres-row-driver] ${table}.${column.name}: ${from} -> ${column.type}:`,
      )
      throw new WriteRefusalError({
        kind: WRITE_REFUSAL.FIELD_TYPE_INCOMPATIBLE,
        column: column.name,
      })
    }
  }

  /** The target table of an FK must exist before the constraint; it is born with the natives only. */
  private async ensureBaseTable(schema: string, slug: string): Promise<void> {
    await this.exec(this.ddl.createTable(schema, slug))
  }

  private async syncForeignKey(
    schema: string,
    table: string,
    column: ColumnSpec,
  ): Promise<void> {
    const foreignKey = column.foreignKey
    if (!foreignKey) return
    await this.ensureBaseTable(schema, foreignKey.table)

    const name = this.ddl.foreignKeyName(table, column.name)
    const rows = await this.query<{ confdeltype: string }>(
      `SELECT confdeltype FROM pg_constraint ` +
        `WHERE conname = $1 AND conrelid = to_regclass($2)`,
      [PgIdentifier.fit(name), PostgresSql.qualified(schema, table)],
    )
    const current = rows[0]
    if (
      current &&
      ON_DELETE_BY_CODE[current.confdeltype] === foreignKey.onDelete
    )
      return
    if (current) await this.exec(this.ddl.dropConstraint(schema, table, name))
    await this.exec(this.ddl.addForeignKey(schema, table, column, foreignKey))
  }

  // ── Lifecycle ────────────────────────────────────────

  /** The child tables of a table: `<slug>__<grupo>`. */
  private async childTables(schema: string, slug: string): Promise<string[]> {
    // ponytail: textual prefix; a slug above 63 bytes (truncated by hash)
    // does not match — a case the `SLUG_MAX_LENGTH` of 80 allows, but
    // nobody creates.
    const prefix = `${PgIdentifier.fit(slug)}__`
    const rows = await this.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables ` +
        `WHERE table_schema = $1 AND table_name LIKE $2`,
      [
        PgIdentifier.fit(schema),
        `${prefix.replace(/[\\%_]/g, (char) => `\\${char}`)}%`,
      ],
    )
    return rows.map((row) => row.table_name)
  }

  async drop(slug: string): Promise<void> {
    const schema = this.schema()
    for (const child of await this.childTables(schema, slug)) {
      await this.exec(this.ddl.dropTable(schema, child))
    }
    await this.exec(this.ddl.dropTable(schema, slug))
  }

  async rename(oldSlug: string, newSlug: string): Promise<void> {
    const schema = this.schema()
    const children = await this.childTables(schema, oldSlug)
    await this.exec(this.ddl.renameTable(schema, oldSlug, newSlug))
    await this.renameTableObjects(schema, newSlug, oldSlug, newSlug)
    const oldPrefix = `${PgIdentifier.fit(oldSlug)}__`
    for (const child of children) {
      const group = child.slice(oldPrefix.length)
      const renamed = `${newSlug}__${group}`
      await this.exec(this.ddl.renameTable(schema, child, renamed))
      await this.renameTableObjects(schema, renamed, child, renamed)
    }
  }

  /**
   * Index and constraint carry the table name: `<tabela>__<coluna>__idx`.
   * Renaming only the table left the objects with the old name, and the next
   * `sync` created a second index (and a second FK) with the new name.
   */
  private async renameTableObjects(
    schema: string,
    table: string,
    oldPrefix: string,
    newPrefix: string,
  ): Promise<void> {
    const from = `${PgIdentifier.fit(oldPrefix)}__`
    const rename = (name: string): string | null => {
      if (!name.startsWith(from)) return null
      return `${newPrefix}__${name.slice(from.length)}`
    }

    for (const indexname of await this.indexNames(schema, table)) {
      const to = rename(indexname)
      if (to) await this.exec(this.ddl.renameIndex(schema, indexname, to))
    }

    for (const conname of await this.foreignKeyNames(schema, table)) {
      const to = rename(conname)
      if (to)
        await this.exec(this.ddl.renameConstraint(schema, table, conname, to))
    }
  }

  async renameField(
    store: RowStore,
    oldSlug: string,
    newSlug: string,
    group?: string,
  ): Promise<void> {
    const schema = this.schema()
    if (group) {
      // A field inside a group: the column belongs to the child table, and the only object
      // that follows it is the filter index.
      const child = PostgresSql.groupTableName(store.slug, group)
      const inner = await this.existingColumns(schema, child)
      if (!inner.has(PgIdentifier.fit(oldSlug))) return
      await this.exec(this.ddl.renameColumn(schema, child, oldSlug, newSlug))
      await this.exec(
        this.ddl.renameIndex(
          schema,
          PostgresSql.constraintName(child, oldSlug, 'idx'),
          PostgresSql.constraintName(child, newSlug, 'idx'),
        ),
      )
      return
    }
    const existing = await this.existingColumns(schema, store.slug)
    if (existing.has(PgIdentifier.fit(oldSlug))) {
      await this.exec(
        this.ddl.renameColumn(schema, store.slug, oldSlug, newSlug),
      )
      // The column objects carry its name: without renaming, the next
      // `sync` created a second index (and a second FK) with the new name.
      for (const suffix of COLUMN_OBJECT_SUFFIXES) {
        await this.exec(
          this.ddl.renameIndex(
            schema,
            PostgresSql.constraintName(store.slug, oldSlug, suffix),
            PostgresSql.constraintName(store.slug, newSlug, suffix),
          ),
        )
      }
      const rows = await this.query<{ conname: string }>(
        `SELECT conname FROM pg_constraint WHERE conname = $1 AND conrelid = to_regclass($2)`,
        [
          PgIdentifier.fit(this.ddl.foreignKeyName(store.slug, oldSlug)),
          PostgresSql.qualified(schema, store.slug),
        ],
      )
      if (rows.length > 0) {
        await this.exec(
          this.ddl.renameConstraint(
            schema,
            store.slug,
            this.ddl.foreignKeyName(store.slug, oldSlug),
            this.ddl.foreignKeyName(store.slug, newSlug),
          ),
        )
      }
      return
    }
    // Group field: it is the child table that changes name.
    const children = await this.childTables(schema, store.slug)
    const child = `${store.slug}__${oldSlug}`
    if (children.includes(PgIdentifier.fit(child))) {
      await this.exec(
        this.ddl.renameTable(schema, child, `${store.slug}__${newSlug}`),
      )
    }
  }

  async ensureDatabase(dataDatabase: string): Promise<void> {
    await this.exec(this.ddl.createSchema(dataDatabase))
  }

  /**
   * Only N:N has a pivot: 1:1 and 1:N store the FK on the row itself. The cardinality
   * comes from the `multiple` of both fields, read from the system — the definition does not
   * carry it.
   */
  private async isManyToMany(
    definition: RelationshipDefinition,
  ): Promise<boolean> {
    // Sequentially, not `Promise.all`: inside a transaction the session does not
    // accept parallel operations (_doc-lib/mongodb.md#crud/transactions).
    const source = await this.fields.isMultiple(definition.source.field._id)
    const target = await this.fields.isMultiple(definition.target.field._id)
    return source && target
  }

  async ensurePivot(definition: RelationshipDefinition): Promise<void> {
    if (!(await this.isManyToMany(definition))) return
    const schema = this.schema()
    await this.exec(this.ddl.createSchema(schema))
    await this.ensureBaseTable(schema, definition.source.table.slug)
    await this.ensureBaseTable(schema, definition.target.table.slug)
    for (const sql of this.ddl.createPivot(
      schema,
      String(definition._id),
      definition.source.table.slug,
      definition.target.table.slug,
    )) {
      await this.exec(sql)
    }
  }

  async dropPivot(definition: RelationshipDefinition): Promise<void> {
    await this.exec(
      this.ddl.dropTable(
        this.schema(),
        PostgresSql.pivotTableName(String(definition._id)),
      ),
    )
  }

  async ensureSourceIndex(store: RowStore): Promise<void> {
    await this.exec(this.ddl.createSourceIndex(this.schema(), store.slug))
  }

  async dropAll(): Promise<void> {
    const schema = this.schema()
    await this.exec(
      `DROP SCHEMA IF EXISTS ${PostgresSql.quote(schema)} CASCADE`,
    )
    await this.exec(this.ddl.createSchema(schema))
  }
}
