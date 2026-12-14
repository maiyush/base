import type { QueryResultRow } from 'pg'

import { PgIdentifier } from '#core/pg-identifier'
import { TenantScope } from '#core/tenant-scope'
import type { Queryable } from '#core/transaction-context'
import { WRITE_REFUSAL, WriteRefusalError } from '#core/write-refusal'
import type { WriteRefusal } from '#core/write-refusal'
import { Database } from '#repositories/shared/database'

/**
 * The Postgres vocabulary of the data tables that more than one entity
 * uses: the table driver (`row-store-postgres.base.ts`) and the pivot of the
 * N:N links (`relationship-link/`). Names, translated errors and the query
 * with the user error already translated.
 */
export class PostgresSql {
  /** `"nome"`, with inner quotes doubled. Already goes through `PgIdentifier.fit`. */
  static quote(name: string): string {
    return `"${PgIdentifier.fit(name).replace(/"/g, '""')}"`
  }

  /** `"schema"."tabela"`. */
  static qualified(schema: string, table: string): string {
    return `${PostgresSql.quote(schema)}.${PostgresSql.quote(table)}`
  }

  /** The child table of a group: `<tabela>__<grupo>`. */
  static groupTableName(table: string, group: string): string {
    return `${table}__${group}`
  }

  /** The pivot table of an N:N definition: `_rel_<id>` (stable across table rename). */
  static pivotTableName(relationshipId: string): string {
    return `_rel_${relationshipId}`
  }

  /** Index/constraint name, deterministic and short enough. */
  static constraintName(...parts: string[]): string {
    return PgIdentifier.fit(parts.join('__'))
  }

  /**
   * The schema of the current plan: the same name as the environment's Mongo data
   * database (`workspace.dataDatabase`), or the installation's — read from the bound
   * handle, as `dataDb()` does, and not from `Env` (which validates the whole
   * environment on import and brought down every translator unit spec). Throws
   * outside a scope, like `dataDb()` — fail-closed.
   */
  static currentDataSchema(): string {
    return (
      TenantScope.currentDataDatabase() ?? Database.requireDatabase().dataName
    )
  }

  // ── Erros ───────────────────────────────────────────────

  private static isPgError(error: unknown): error is { code?: string } {
    return typeof error === 'object' && error !== null && 'code' in error
  }

  /** `undefined_table`: the pivot of a definition that is not N:N, or not yet created. */
  static readonly PG_UNDEFINED_TABLE = '42P01'

  /** `in_failed_sql_transaction`: a command after an error in the same transaction. */
  static readonly PG_FAILED_TRANSACTION = '25P02'

  static isPgErrorCode(error: unknown, code: string): boolean {
    return PostgresSql.isPgError(error) && error.code === code
  }

  private static readonly TYPE_MISMATCH: WriteRefusal = {
    kind: WRITE_REFUSAL.VALUE_TYPE_MISMATCH,
  }

  /**
   * The Postgres errors that are the **user's**, like the refusal the use-case
   * translates to the `code` the client compares. The rest (connection, syntax,
   * permission) stays a 500, which is what it is.
   *
   * - `23503`: foreign key. It is the `ON DELETE RESTRICT` of a
   *   relationship, or a target id that does not exist.
   * - `23505`: unique index — the IS_UNIQUE validation already blocks it before; here it is the
   *   race between two writes, and the second loses.
   * - `23502`: NOT NULL — the pivot `order` without a value.
   * - `22P02`/`22003`/`22007`/`22008`/`42804`: a value that does not fit the
   *   column type (text in an INTEGER, invalid date, `$inc` on text).
   * - `2201W`: negative `LIMIT`.
   */
  private static readonly TRANSLATED: Readonly<Record<string, WriteRefusal>> = {
    '23503': { kind: WRITE_REFUSAL.RELATIONSHIP_RESTRICT },
    '23505': { kind: WRITE_REFUSAL.UNIQUE_VIOLATION },
    '23502': { kind: WRITE_REFUSAL.VALUE_REQUIRED },
    '22P02': PostgresSql.TYPE_MISMATCH,
    '22003': PostgresSql.TYPE_MISMATCH,
    '22007': PostgresSql.TYPE_MISMATCH,
    '22008': PostgresSql.TYPE_MISMATCH,
    '42804': PostgresSql.TYPE_MISMATCH,
    '2201W': { kind: WRITE_REFUSAL.INVALID_PARAMETERS },
  }

  /**
   * The Postgres error that is the user's becomes `WriteRefusalError`; the rest passes
   * as it came. Thrown, not returned: inside `transaction.run` and the serialized DDL
   * it is the throw that triggers the ROLLBACK.
   */
  static translatePgError(this: void, error: unknown): unknown {
    if (!PostgresSql.isPgError(error) || typeof error.code !== 'string')
      return error
    const refusal = PostgresSql.TRANSLATED[error.code]
    if (!refusal) return error
    return new WriteRefusalError(refusal)
  }

  /**
   * The rows of a query, with the user error translated. With
   * `missingTable: 'empty'`, a missing table (`42P01`) is "no row" — what the
   * pivot of a definition that is not N:N returns.
   */
  static async pgRows<R extends QueryResultRow>(
    executor: Queryable,
    sql: string,
    values: unknown[] = [],
    options: { missingTable?: 'empty' | 'throw' } = {},
  ): Promise<R[]> {
    try {
      const result = await executor.query<R>(sql, values)
      return result.rows
    } catch (error) {
      if (
        options.missingTable === 'empty' &&
        PostgresSql.isPgErrorCode(error, PostgresSql.PG_UNDEFINED_TABLE)
      )
        return []
      throw PostgresSql.translatePgError(error)
    }
  }

  // ── Limites do tradutor ───────────────────────────────────

  /**
   * What the Postgres driver does **not** translate and refuses with a stable reason (the 501
   * the use-case translates) instead of silently degrading: an operator outside the grammar (`$elemMatch`,
   * `$rename`, pipeline update), a path the table does not have in `sort` or
   * `distinct`, a group field in either of those (they lived in a child table), and
   * a `$regex` flag other than `i`. Silencing gave a wrong result — a list
   * without order, an empty `distinct` — and the client had no way to know.
   */
  static pgUnsupportedOperator(what: string): WriteRefusalError {
    return new WriteRefusalError({
      kind: WRITE_REFUSAL.UNSUPPORTED_OPERATOR,
      what,
    })
  }

  static pgUnsupportedPath(what: string): WriteRefusalError {
    return new WriteRefusalError({
      kind: WRITE_REFUSAL.UNSUPPORTED_PATH,
      what,
    })
  }
}
