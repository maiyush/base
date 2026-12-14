/**
 * Migration: row-access guard (marker only / no-op).
 *
 * Row access control is evaluated at runtime by RowAccessGuardService
 * (per-group visibility, creator bypass, time window). The visibility field
 * (DROPDOWN) and the backfill of existing rows are created at bind time
 * (`onTableBound`, idempotent via `$exists: false`). There is no standalone backfill.
 *
 * This migration only records the marker to keep the version trail complete.
 *
 * Idempotent via a marker in the Setting singleton:
 *   - MIGRATION_ROW_ACCESS_GUARD_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/22-migrate-row-access-guard.ts
 *   Prod: node database/migrations/22-migrate-row-access-guard.js
 */

import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Guard de acesso por linha'

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_ROW_ACCESS_GUARD_AT',
  async run(): Promise<string> {
    return 'nada a migrar: enforcement em runtime + bind-time'
  },
})
