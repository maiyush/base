/**
 * Migration: separates the `tableScope.mode = 'all'` that was a factory default from
 * the one that was the operator's choice.
 *
 * `all` carried two meanings. It was the value every extension was born
 * carrying -- nobody configured anything -- and it was also the explicit choice
 * "applies to every table". `RowAccessGuardService` had to treat the
 * first case as "do not enforce", and so it skipped the guard in both: whoever
 * bound to every table turned the guard off on all of them.
 *
 * The code now has `none` for "never configured". This migration reclassifies
 * what is already written, and the criterion is the configuration trace:
 *
 *   - `tableSettings` with keys   -> the table **was protected**. Becomes
 *     `specific`, with the ids of the configured tables (merged with those
 *     `tableIds` already had).
 *   - empty `tableSettings`       -> nobody configured it. Becomes `none`.
 *
 * Without it an existing installation would read the old default as an explicit
 * choice, and every table would start denying reads to non-privileged users.
 *
 * Runs on both collections: `extension-workspace-states` (the workspace's decision,
 * which is what counts) and `extensions` (the catalog, whose field is the factory
 * default of a new workspace).
 *
 * Idempotent via a marker in the instance Setting:
 *   - MIGRATION_EXTENSION_TABLE_SCOPE_NONE_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/52-migrate-extension-table-scope-none.ts
 *   Prod: node database/migrations/52-migrate-extension-table-scope-none.js
 */

import type { Db } from 'mongodb'

import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Extensões: escopo de tabela nunca configurado'

const COLLECTIONS = ['extension-workspace-states', 'extensions'] as const

type ScopedDocument = {
  _id: unknown
  tableScope?: { mode?: string; tableIds?: string[] }
  tableSettings?: Record<string, unknown>
}

class MigrateExtensionTableScopeNone {
  /**
   * The scope the document gets, or `null` when nothing changes.
   *
   * Only touches `all` and documents without `tableScope`: `specific` is already an
   * explicit choice and `none` was already migrated.
   */
  static nextScope(
    document: ScopedDocument,
  ): { mode: string; tableIds: string[] } | null {
    const mode = document.tableScope?.mode ?? 'all'
    if (mode !== 'all') return null

    const configured = Object.keys(document.tableSettings ?? {})
    const existing = document.tableScope?.tableIds ?? []
    const tableIds = [...new Set([...existing, ...configured])]

    if (tableIds.length === 0) return { mode: 'none', tableIds: [] }

    return { mode: 'specific', tableIds }
  }

  static async migrateCollection(
    db: Db,
    name: string,
  ): Promise<{ protectedCount: number; clearedCount: number }> {
    const collection = db.collection<ScopedDocument>(name)
    const now = new Date()
    let protectedCount = 0
    let clearedCount = 0

    for await (const document of collection.find({})) {
      const tableScope = MigrateExtensionTableScopeNone.nextScope(document)
      if (!tableScope) continue

      await collection.updateOne(
        { _id: document._id },
        { $set: { tableScope, updatedAt: now } },
      )

      if (tableScope.mode === 'specific') protectedCount += 1
      if (tableScope.mode === 'none') clearedCount += 1
    }

    return { protectedCount, clearedCount }
  }
}

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_EXTENSION_TABLE_SCOPE_NONE_AT',
  async run({ db, logger }): Promise<string> {
    let protectedTotal = 0
    let clearedTotal = 0

    for (const name of COLLECTIONS) {
      const { protectedCount, clearedCount } =
        await MigrateExtensionTableScopeNone.migrateCollection(db, name)
      logger.item(
        `${name}: ${protectedCount} vínculo(s) preservado(s), ${clearedCount} marcado(s) como não configurado`,
      )
      protectedTotal += protectedCount
      clearedTotal += clearedCount
    }

    return `${protectedTotal} vínculo(s) explícito(s) preservado(s), ${clearedTotal} escopo(s) reclassificado(s) como 'none'`
  },
})
