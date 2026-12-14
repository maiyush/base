/**
 * Migration: "Baixar CSV" and "Enviar CSV" become actions of their own on the
 * table (decision #63).
 *
 * Exporting CSV was guarded by `VIEW_ROW` and importing by `CREATE_ROW` (the
 * CSV template, by `VIEW_TABLE`). The routes now require `EXPORT_ROW_CSV` and
 * `IMPORT_ROW_CSV` **and** the old action. Without this migration the update
 * takes the CSV away from everyone who is not MASTER or owner: no table has a
 * binding for the new key, and no group has the capability.
 *
 * Two steps, both only add:
 *   1. `tables`: `permissions.EXPORT_ROW_CSV` copies the `VIEW_ROW` binding and
 *      `permissions.IMPORT_ROW_CSV` the `CREATE_ROW` one, only where the new
 *      key does not exist yet.
 *   2. groups: whoever has the `VIEW_ROW` capability gets `EXPORT_ROW_CSV`,
 *      and whoever has `CREATE_ROW` gets `IMPORT_ROW_CSV`. Both `Permission`
 *      documents are created here by upsert (the migrations run before the
 *      seeders).
 *
 * The metadata (tables, groups) lives in the system database on both data
 * drivers, so only the raw Mongo driver is used here.
 *
 * Idempotent: step 1 only takes a table without the key, and `$addToSet` does
 * not duplicate. Marker in the instance Setting:
 *   - MIGRATION_TABLE_CSV_PERMISSIONS_AT
 *
 *   Docker: runs in the post-deploy command (`scripts/migrate.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/90-migrate-table-csv-permissions.ts
 */

import { TABLE_PERMISSION } from '@lowcodejs/shared'

import { Capability } from './_shared.capability'
import type { MigrationOutcome } from '../runners/migration-runner'
import { MigrationRunner } from '../runners/migration-runner'

/** New action -> the action whose binding (table) and capability (group) it inherits. */
const INHERITS = [
  {
    added: TABLE_PERMISSION.EXPORT_ROW_CSV,
    source: TABLE_PERMISSION.VIEW_ROW,
  },
  {
    added: TABLE_PERMISSION.IMPORT_ROW_CSV,
    source: TABLE_PERMISSION.CREATE_ROW,
  },
] as const

await MigrationRunner.runMigration({
  title: 'Permissões de CSV por tabela',
  marker: 'MIGRATION_TABLE_CSV_PERMISSIONS_AT',
  async run({ db, logger }): Promise<MigrationOutcome> {
    const tables = db.collection('tables')
    const permissions = db.collection('permissions')
    const groups = db.collection('user-groups')
    const now = new Date()

    let copied = 0
    for (const { added, source } of INHERITS) {
      const result = await tables.updateMany(
        {
          [`permissions.${source}`]: { $exists: true },
          [`permissions.${added}`]: { $exists: false },
        },
        [{ $set: { [`permissions.${added}`]: `$permissions.${source}` } }],
      )
      copied += result.modifiedCount
    }
    logger.item(`${copied} binding(s) de tabela copiado(s)`)

    let granted = 0
    let pending = false
    for (const { added, source } of INHERITS) {
      const sourcePermission = await permissions.findOne({ slug: source })
      if (!sourcePermission) {
        // New installation: the seeder has not created any permission yet,
        // and there is no group to inherit. Keeps the marker for after the seed.
        pending = true
        continue
      }

      const created = await Capability.ensureCapability(permissions, added, now)
      if (!created) continue

      granted += await Capability.grantCapability(
        groups,
        { permissions: sourcePermission._id },
        created._id,
        now,
      )
    }
    logger.item(`${granted} grupo(s) atualizado(s)`)

    const summary = `${copied} binding(s) copiado(s), ${granted} grupo(s) com a capacidade nova`
    if (pending) {
      return {
        summary: `${summary}; permissão de origem ainda não semeada`,
        keepPending: true,
      }
    }
    return summary
  },
})
