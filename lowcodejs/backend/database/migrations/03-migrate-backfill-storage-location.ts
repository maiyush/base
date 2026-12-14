/**
 * Migration: backfill storage.location field on existing Storage docs.
 *
 * Idempotent via marker field in the Setting singleton:
 *   - MIGRATION_STORAGE_LOCATION_AT (set after backfill completes)
 *
 * Safe to run on every container boot: second run is a no-op (single findOne).
 *
 * Populates `location` and `migration_status` on every Storage doc that lacks
 * them. The active driver is read directly from the Setting singleton in the
 * database (NOT from process.env). The Setting document is the only source of
 * the active driver; nothing is ever synced into process.env.
 *
 * Usage:
 *   node --import @swc-node/register/esm-register database/migrations/03-migrate-backfill-storage-location.ts            # backfill (skips if already done)
 *   node --import @swc-node/register/esm-register database/migrations/03-migrate-backfill-storage-location.ts -- --force # re-run ignoring marker
 *   (the .sh 03 wrapper is disabled; the backfill runs through the storage-migration feature)
 *
 * Environment variables required:
 *   DATABASE_URL - MongoDB connection string
 *   DB_DATABASE  - System database name
 */

import { MigrationRunner } from '../runners/migration-runner'

type SettingDriverDoc = { STORAGE_DRIVER?: 'local' | 's3' | null }

await MigrationRunner.runMigration({
  title: 'Local dos arquivos (storage)',
  marker: 'MIGRATION_STORAGE_LOCATION_AT',
  async run({ db }): Promise<string> {
    const setting = await db
      .collection<SettingDriverDoc>('settings')
      .findOne({ workspace: null })
    const driver: 'local' | 's3' = setting?.STORAGE_DRIVER ?? 'local'

    const result = await MigrationRunner.backfillMissing(
      db.collection('storage'),
      {
        $or: [
          { location: { $exists: false } },
          { migration_status: { $exists: false } },
        ],
      },
      { $set: { location: driver, migration_status: 'idle' } },
    )

    return `${result.updated} de ${result.total} arquivos marcados (driver ${driver})`
  },
})
