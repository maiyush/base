import { PostgresSql } from '#repositories/shared/postgres'
import type {
  ColumnSpec,
  ForeignKeySpec,
  GroupShape,
  PgColumnType,
} from '#repositories/shared/postgres-column-map'
/** The index/constraint suffixes that `postgres-column-map` generates per column. */
// `uniq` stays in the list only so the old index (which counted drafts) is
// recognized and dropped by `dropStaleIndexes`; the current one is `puniq`.
export const COLUMN_OBJECT_SUFFIXES = [
  'idx',
  'uniq',
  'puniq',
  'fk_uniq',
] as const

/**
 * The SQL definition text: schema, table, column, index, foreign
 * key, child table and pivot. It only generates strings — the driver
 * executes them, and that is what makes this testable without a database. Every command is
 * idempotent (`IF NOT EXISTS`), because `open()` runs on every compilation.
 *
 * Concrete service, no contract: it does no I/O (`solid.md`, "Quando criar
 * contrato").
 */
export class PostgresDdl {
  createSchema(schema: string): string {
    return `CREATE SCHEMA IF NOT EXISTS ${PostgresSql.quote(schema)}`
  }

  /** The table is born with identity and timestamps only; columns come in through `addColumn`. */
  createTable(schema: string, table: string): string {
    return (
      `CREATE TABLE IF NOT EXISTS ${PostgresSql.qualified(schema, table)} (` +
      `"_id" text PRIMARY KEY, ` +
      `"createdAt" timestamptz NOT NULL DEFAULT now(), ` +
      `"updatedAt" timestamptz NOT NULL DEFAULT now())`
    )
  }

  /**
   * The child table of a group: each item is a row, with the parent key
   * (`ON DELETE CASCADE`: deleting the row deletes the items) and the position in the list.
   */
  createGroupTable(schema: string, parent: string, group: GroupShape): string {
    return (
      `CREATE TABLE IF NOT EXISTS ${PostgresSql.qualified(schema, group.table)} (` +
      `"_id" text PRIMARY KEY, ` +
      `"_parent" text NOT NULL REFERENCES ${PostgresSql.qualified(schema, parent)}("_id") ON DELETE CASCADE, ` +
      `"_position" integer NOT NULL DEFAULT 0, ` +
      `"createdAt" timestamptz NOT NULL DEFAULT now(), ` +
      `"updatedAt" timestamptz NOT NULL DEFAULT now())`
    )
  }

  createGroupParentIndex(schema: string, group: GroupShape): string {
    return (
      `CREATE INDEX IF NOT EXISTS ${PostgresSql.quote(PostgresSql.constraintName(group.table, '_parent', 'idx'))} ` +
      `ON ${PostgresSql.qualified(schema, group.table)} ("_parent", "_position")`
    )
  }

  addColumn(schema: string, table: string, column: ColumnSpec): string {
    return (
      `ALTER TABLE ${PostgresSql.qualified(schema, table)} ` +
      `ADD COLUMN IF NOT EXISTS ${PostgresSql.quote(column.name)} ${column.type}`
    )
  }

  /**
   * The expression that converts the stored value to the new type. Empty text
   * becomes NULL before the numeric/date cast; what does not convert makes Postgres
   * refuse the whole ALTER — and the data stays as it was.
   */
  castExpression(column: string, from: PgColumnType, to: PgColumnType): string {
    const source = PostgresSql.quote(column)
    const fromList = from.endsWith('[]')
    const toList = to.endsWith('[]')

    if (from === 'text' && (to === 'bigint' || to === 'numeric'))
      return `NULLIF(trim(${source}), '')::${to}`
    if (from === 'text' && to === 'timestamptz')
      return `NULLIF(trim(${source}), '')::timestamptz`
    if (from === 'text' && to === 'boolean')
      return `NULLIF(trim(${source}), '')::boolean`
    if (!fromList && toList && from !== 'jsonb')
      return `CASE WHEN ${source} IS NULL THEN NULL ELSE ARRAY[${source}::text]::${to} END`
    // An empty list becomes NULL, not '': the 1:N FK that was born a list (before
    // 2.29) goes back to text, and '' would violate the foreign key.
    if (fromList && !toList && to === 'text')
      return `NULLIF(array_to_string(${source}, ','), '')`
    if (to === 'jsonb') return `to_jsonb(${source})`
    if (from === 'jsonb' && to === 'text') return `${source}::text`
    return `${source}::${to}`
  }

  alterColumnType(
    schema: string,
    table: string,
    column: string,
    from: PgColumnType,
    to: PgColumnType,
  ): string {
    return (
      `ALTER TABLE ${PostgresSql.qualified(schema, table)} ` +
      `ALTER COLUMN ${PostgresSql.quote(column)} TYPE ${to} USING ${this.castExpression(column, from, to)}`
    )
  }

  renameColumn(
    schema: string,
    table: string,
    from: string,
    to: string,
  ): string {
    return (
      `ALTER TABLE ${PostgresSql.qualified(schema, table)} ` +
      `RENAME COLUMN ${PostgresSql.quote(from)} TO ${PostgresSql.quote(to)}`
    )
  }

  renameIndex(schema: string, from: string, to: string): string {
    return `ALTER INDEX IF EXISTS ${PostgresSql.qualified(schema, from)} RENAME TO ${PostgresSql.quote(to)}`
  }

  renameConstraint(
    schema: string,
    table: string,
    from: string,
    to: string,
  ): string {
    return (
      `ALTER TABLE ${PostgresSql.qualified(schema, table)} ` +
      `RENAME CONSTRAINT ${PostgresSql.quote(from)} TO ${PostgresSql.quote(to)}`
    )
  }

  renameTable(schema: string, from: string, to: string): string {
    return `ALTER TABLE ${PostgresSql.qualified(schema, from)} RENAME TO ${PostgresSql.quote(to)}`
  }

  dropTable(schema: string, table: string): string {
    return `DROP TABLE IF EXISTS ${PostgresSql.qualified(schema, table)} CASCADE`
  }

  createIndex(schema: string, table: string, column: ColumnSpec): string {
    let method = 'btree'
    if (column.index === 'gin') method = 'gin'
    return (
      `CREATE INDEX IF NOT EXISTS ${PostgresSql.quote(PostgresSql.constraintName(table, column.name, 'idx'))} ` +
      `ON ${PostgresSql.qualified(schema, table)} USING ${method} (${PostgresSql.quote(column.name)})`
    )
  }

  /**
   * The IS_UNIQUE validation, in the database: unique among the published rows outside the
   * trash. The auto-save draft skips validations, and counted here it
   * gave 409 on Postgres and 201 on Mongo.
   */
  createUniqueIndex(
    schema: string,
    table: string,
    column: ColumnSpec,
    options: { hasStatus: boolean },
  ): string {
    // A table without the native `status` column (older than the natives) has no
    // draft: the predicate is only the trash.
    let where = `"trashedAt" IS NULL`
    if (options.hasStatus) where += ` AND "status" IS DISTINCT FROM 'draft'`
    return (
      `CREATE UNIQUE INDEX IF NOT EXISTS ${PostgresSql.quote(PostgresSql.constraintName(table, column.name, 'puniq'))} ` +
      `ON ${PostgresSql.qualified(schema, table)} (${PostgresSql.quote(column.name)}) WHERE ${where}`
    )
  }

  /** 1:1: each target is pointed to by at most one row. */
  createForeignKeyUniqueIndex(
    schema: string,
    table: string,
    column: ColumnSpec,
  ): string {
    return (
      `CREATE UNIQUE INDEX IF NOT EXISTS ${PostgresSql.quote(PostgresSql.constraintName(table, column.name, 'fk_uniq'))} ` +
      `ON ${PostgresSql.qualified(schema, table)} (${PostgresSql.quote(column.name)}) WHERE ${PostgresSql.quote(column.name)} IS NOT NULL`
    )
  }

  dropIndex(schema: string, name: string): string {
    return `DROP INDEX IF EXISTS ${PostgresSql.qualified(schema, name)}`
  }

  foreignKeyName(table: string, column: string): string {
    return PostgresSql.constraintName(table, column, 'fk')
  }

  addForeignKey(
    schema: string,
    table: string,
    column: ColumnSpec,
    foreignKey: ForeignKeySpec,
  ): string {
    return (
      `ALTER TABLE ${PostgresSql.qualified(schema, table)} ` +
      `ADD CONSTRAINT ${PostgresSql.quote(this.foreignKeyName(table, column.name))} ` +
      `FOREIGN KEY (${PostgresSql.quote(column.name)}) REFERENCES ${PostgresSql.qualified(schema, foreignKey.table)}("_id") ` +
      `ON DELETE ${foreignKey.onDelete}`
    )
  }

  dropConstraint(schema: string, table: string, name: string): string {
    return `ALTER TABLE ${PostgresSql.qualified(schema, table)} DROP CONSTRAINT IF EXISTS ${PostgresSql.quote(name)}`
  }

  /**
   * The N:N pivot of a definition: both foreign keys cascading (a deleted row
   * takes its links along), the unique pair and the order per side.
   */
  createPivot(
    schema: string,
    relationshipId: string,
    sourceTable: string,
    targetTable: string,
  ): string[] {
    const name = PostgresSql.pivotTableName(relationshipId)
    return [
      `CREATE TABLE IF NOT EXISTS ${PostgresSql.qualified(schema, name)} (` +
        `"_id" text PRIMARY KEY, ` +
        `"sourceId" text NOT NULL REFERENCES ${PostgresSql.qualified(schema, sourceTable)}("_id") ON DELETE CASCADE, ` +
        `"targetId" text NOT NULL REFERENCES ${PostgresSql.qualified(schema, targetTable)}("_id") ON DELETE CASCADE, ` +
        `"order" integer NOT NULL DEFAULT 0, ` +
        `"metadata" jsonb, ` +
        `"createdAt" timestamptz NOT NULL DEFAULT now(), ` +
        `"updatedAt" timestamptz NOT NULL DEFAULT now(), ` +
        `UNIQUE ("sourceId", "targetId"))`,
      `CREATE INDEX IF NOT EXISTS ${PostgresSql.quote(PostgresSql.constraintName(name, 'source', 'idx'))} ` +
        `ON ${PostgresSql.qualified(schema, name)} ("sourceId", "order")`,
      `CREATE INDEX IF NOT EXISTS ${PostgresSql.quote(PostgresSql.constraintName(name, 'target', 'idx'))} ` +
        `ON ${PostgresSql.qualified(schema, name)} ("targetId", "order")`,
    ]
  }

  /** The partial index of the installation import, over the `_source` jsonb. */
  createSourceIndex(schema: string, table: string): string {
    return (
      `CREATE UNIQUE INDEX IF NOT EXISTS ${PostgresSql.quote(PostgresSql.constraintName(table, 'installation_import_source_idx'))} ` +
      `ON ${PostgresSql.qualified(schema, table)} (("_source"->>'connectionId'), ("_source"->>'sourceId')) ` +
      `WHERE "_source"->>'sourceId' IS NOT NULL`
    )
  }
}
