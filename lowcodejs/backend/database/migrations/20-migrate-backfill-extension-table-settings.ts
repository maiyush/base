/**
 * Migration: backfill of the `tableSettings` field in existing Extension docs.
 *
 * The row-access guard added `tableSettings: Mixed` (default {}) to the Extension
 * model, a tableId -> extension settings map. Mongoose applies the default only
 * on new reads/writes; this migration persists `{}` on old docs that still
 * lack the field. It does not overwrite existing values.
 *
 * Idempotent via a marker in the Setting singleton:
 *   - MIGRATION_EXTENSION_TABLE_SETTINGS_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/20-migrate-backfill-extension-table-settings.ts
 *   Prod: node database/migrations/20-migrate-backfill-extension-table-settings.js
 */

import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'tableSettings das extensões'

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_EXTENSION_TABLE_SETTINGS_AT',
  async run({ db }): Promise<string> {
    const result = await MigrationRunner.backfillMissing(
      db.collection('extensions'),
      { tableSettings: { $exists: false } },
      { $set: { tableSettings: {} } },
    )

    return `${result.updated} de ${result.total} extensões atualizadas`
  },
})
