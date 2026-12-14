/**
 * Migration: multi-account sessions (marker only / no-op).
 *
 * Multi-account sessions are purely based on indexed cookies
 * (accessToken_<id> / refreshToken_<id> + activeAccountId). No new field in the
 * User model nor a new collection. There is no data to migrate; legacy
 * single-account sessions keep working through the session service's cookie fallback.
 *
 * This migration only records the marker to keep the version trail complete.
 *
 * Idempotent via a marker in the Setting singleton:
 *   - MIGRATION_AUTH_MULTI_ACCOUNT_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/21-migrate-auth-multi-account.ts
 *   Prod: node database/migrations/21-migrate-auth-multi-account.js
 */

import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Sessões multi-conta'

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_AUTH_MULTI_ACCOUNT_AT',
  async run(): Promise<string> {
    return 'nada a migrar: multi-conta é cookie-only'
  },
})
