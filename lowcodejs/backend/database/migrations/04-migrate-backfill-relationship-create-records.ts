/**
 * Migration: backfill allowCreateRelationshipRecords on existing Field docs.
 *
 * Idempotent via marker field in the Setting singleton:
 *   - MIGRATION_RELATIONSHIP_CREATE_RECORDS_AT
 *
 * The migration never overwrites existing values. It only sets
 * `allowCreateRelationshipRecords=false` on Field documents where the property
 * does not exist yet.
 *
 * Usage:
 *   node --import @swc-node/register/esm-register database/migrations/04-migrate-backfill-relationship-create-records.ts            # backfill (skips if already done)
 *   node --import @swc-node/register/esm-register database/migrations/04-migrate-backfill-relationship-create-records.ts -- --force # re-run ignoring marker
 *   (no boot Docker roda via scripts/migrations/04-migrate-backfill-relationship-create-records.sh)
 *
 * Environment variables required:
 *   DATABASE_URL - MongoDB connection string
 *   DB_DATABASE  - System database name
 */

import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Criação de registros em relacionamentos'

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_RELATIONSHIP_CREATE_RECORDS_AT',
  async run({ db }): Promise<string> {
    const result = await MigrationRunner.backfillMissing(
      db.collection('fields'),
      { allowCreateRelationshipRecords: { $exists: false } },
      { $set: { allowCreateRelationshipRecords: false } },
    )

    return `${result.updated} de ${result.total} campos atualizados`
  },
})
