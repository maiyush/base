import type { RelationshipDefinition } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { RowRepository } from '#repositories/row/row.repository'
import type { RowTable } from '#repositories/row/row.repository'

/**
 * The lifecycle of a dynamic table **in the database**: delete, rename,
 * rename a field, N:N pivot, import index, the space of an environment.
 *
 * A role interface over `RowRepository`: of the ~20 consumers of the rows, only
 * half a dozen touch the lifecycle, and whoever reads a row does not need to inject `drop`.
 * It joins to the lifecycle the forgetting of the cached store.
 */
@Service()
export default class TableLifecycleService {
  constructor(private readonly rows: RowRepository) {}

  /** Deletes the table/collection (and children/pivots) and forgets the cached store. */
  async drop(slug: string, tableId?: string): Promise<void> {
    await this.rows.drop(slug)
    if (tableId) this.rows.invalidate(tableId)
  }

  /** The table slug changed: the table/collection follows along. */
  async rename(
    oldSlug: string,
    newSlug: string,
    tableId?: string,
  ): Promise<void> {
    await this.rows.rename(oldSlug, newSlug)
    if (tableId) this.rows.invalidate(tableId)
  }

  /** A field slug changed: the stored records follow along. */
  async renameField(
    table: RowTable,
    oldSlug: string,
    newSlug: string,
    group?: string,
  ): Promise<void> {
    await this.rows.renameField(table, oldSlug, newSlug, group)
  }

  /** Ensures the space of a new environment (database/schema). */
  async ensureDatabase(dataDatabase: string): Promise<void> {
    await this.rows.ensureDatabase(dataDatabase)
  }

  /** Ensures the storage of the N:N links of a definition. */
  async ensurePivot(definition: RelationshipDefinition): Promise<void> {
    await this.rows.ensurePivot(definition)
  }

  /** The inverse of `ensurePivot`. */
  async dropPivot(definition: RelationshipDefinition): Promise<void> {
    await this.rows.dropPivot(definition)
  }

  /** The partial index of the installation import. */
  async ensureSourceIndex(table: RowTable): Promise<void> {
    await this.rows.ensureSourceIndex(table)
  }

  /** Deletes all tables of the current environment. Maintenance and tests. */
  async dropAll(): Promise<void> {
    await this.rows.dropAll()
    this.rows.invalidateAll()
  }
}
