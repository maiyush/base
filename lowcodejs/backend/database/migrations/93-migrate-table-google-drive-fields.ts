/**
 * Migration: gives every table written before the Google Drive integration its
 * (empty) `googleDriveFields` mapping.
 *
 * The `default` of the model only applies on insert, so a table saved before the
 * integration has no `googleDriveFields` in its document. The Drive menu read the key
 * straight off the table and the listing crashed on any of them (decision #71). The read
 * now fills the same empty mapping (`GoogleDriveMappingDefaults`), and this brings the
 * stored documents in line, so nothing depends on that fallback.
 *
 * The filter `googleDriveFields: null` matches a missing key and an explicit `null`; a
 * table that already saved a mapping is never touched. It runs without a scope filter on
 * purpose, trashed tables included: `tables` holds every workspace's, and a table
 * restored from the trash must not come back without the key.
 *
 * The collection lives in the system database on both data drivers, so only the raw Mongo
 * driver is used. Idempotent: a second run finds nothing to fill. Marker in the instance
 * Setting:
 *   - MIGRATION_TABLE_GOOGLE_DRIVE_FIELDS_AT
 *
 *   Docker: runs in the post-deploy command (`scripts/migrate.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/93-migrate-table-google-drive-fields.ts
 */

import { GoogleDriveMappingDefaults } from '@lowcodejs/shared'

import { MigrationRunner } from '../runners/migration-runner'

await MigrationRunner.runMigration({
  title: 'Tabelas: mapeamento do Google Drive',
  marker: 'MIGRATION_TABLE_GOOGLE_DRIVE_FIELDS_AT',
  async run({ db, logger }): Promise<string> {
    const result = await db
      .collection('tables')
      .updateMany(
        { googleDriveFields: null },
        { $set: { googleDriveFields: GoogleDriveMappingDefaults.of() } },
      )

    logger.item(`${result.modifiedCount} tabela(s) em tables`)

    return `${result.modifiedCount} tabela(s) com o mapeamento do Google Drive vazio`
  },
})
