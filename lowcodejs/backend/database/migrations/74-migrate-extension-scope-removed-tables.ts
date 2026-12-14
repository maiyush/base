/**
 * Migration: removes from the extensions' scope and per-table settings the ids of
 * tables that no longer exist.
 *
 * The `table.removed` subscriber
 * (`app/services/extension-table-cleanup/`) forgets the deleted table
 * from now on; those deleted before it remained in `tableScope.tableIds` and
 * in the `tableSettings` keys. Symptoms: "1 tabela
 * selecionada" of a dead table in the Workshop, the scope dialog opening without
 * a table and the Row Access Control listing the raw id.
 *
 * Only an id that **does not exist** in the `tables` collection leaves. A table in the trash
 * (`trashed: true`) stays: it can be restored, and the link comes back with it.
 * The `mode` does not change — `specific` with an empty list binds nothing, and switching
 * to `none` would be deciding for the operator.
 *
 * Runs on both collections, like 52: `extension-workspace-states` (the workspace's
 * decision) and `extensions` (the factory default).
 *
 * Idempotent by construction: on the second pass every remaining id exists.
 *
 *   Docker: runs on its own on boot (`docker-entry-point.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/74-migrate-extension-scope-removed-tables.ts
 */
import type { Db } from 'mongodb'
import { ObjectId } from 'mongodb'

import { MigrationRunner } from '../runners/migration-runner'

const COLLECTIONS = ['extension-workspace-states', 'extensions'] as const

// An id out of format belongs to no table: it leaves along with the deleted ones.
const HEX_ID = /^[0-9a-f]{24}$/i

type ScopedDocument = {
  _id: unknown
  tableScope?: { mode?: string; tableIds?: unknown[] }
  tableSettings?: Record<string, unknown> | null
}

class MigrateExtensionScopeRemovedTables {
  /** The ids (text) that exist in `tables`, including in the trash. */
  static async existingTableIds(
    db: Db,
    ids: ReadonlyArray<string>,
  ): Promise<Set<string>> {
    const valid = [...new Set(ids)].filter((id) => HEX_ID.test(id))
    if (valid.length === 0) return new Set()
    const docs = await db
      .collection('tables')
      .find(
        { _id: { $in: valid.map((id) => new ObjectId(id)) } },
        { projection: { _id: 1 } },
      )
      .toArray()
    return new Set(docs.map((doc) => String(doc._id)))
  }

  static async migrateCollection(db: Db, name: string): Promise<number> {
    const collection = db.collection<ScopedDocument>(name)
    let updated = 0

    for await (const document of collection.find({})) {
      const tableIds = (document.tableScope?.tableIds ?? []).map(String)
      const settings = document.tableSettings ?? {}
      const referenced = [...tableIds, ...Object.keys(settings)]
      if (referenced.length === 0) continue

      const existing =
        await MigrateExtensionScopeRemovedTables.existingTableIds(
          db,
          referenced,
        )
      const keptIds = tableIds.filter((id) => existing.has(id))
      const removedKeys = Object.keys(settings).filter(
        (id) => !existing.has(id),
      )
      if (keptIds.length === tableIds.length && removedKeys.length === 0) {
        continue
      }

      const unset: Record<string, ''> = {}
      for (const key of removedKeys) unset[`tableSettings.${key}`] = ''

      const update: Record<string, Record<string, unknown>> = {
        $set: { 'tableScope.tableIds': keptIds },
      }
      if (removedKeys.length > 0) update.$unset = unset

      await collection.updateOne({ _id: document._id }, update)
      updated += 1
    }

    return updated
  }
}

await MigrationRunner.runMigration({
  title: 'Extensoes: escopo sem tabelas apagadas',
  marker: 'MIGRATION_EXTENSION_SCOPE_REMOVED_TABLES_AT',
  async run({ db }): Promise<{ summary: string }> {
    const parts: string[] = []
    for (const name of COLLECTIONS) {
      const updated =
        await MigrateExtensionScopeRemovedTables.migrateCollection(db, name)
      parts.push(`${name}: ${updated}`)
    }
    return { summary: `documentos ajustados — ${parts.join(', ')}` }
  },
})
