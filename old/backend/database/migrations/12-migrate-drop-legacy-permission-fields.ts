/**
 * Migration: removes the legacy permission fields from the documents.
 *
 * After backfills 09 (table-permissions), 10 (field-permissions) and 11
 * (menu-visibility) populated the new model, the old fields become dead data.
 * This migration `$unset`s them:
 *   - tables: `visibility`, `collaboration`, `administrators`
 *   - fields: `showInList`, `showInForm`, `showInDetail`
 *
 * `showInFilter` is NOT removed: it is not a permission, it is filter-bar config.
 *
 * Safety: only removes from documents that ALREADY have the new model
 * (`permissions` present and not null). So, if for some reason a document was
 * not migrated, its legacy fields are kept until the backfill runs.
 *
 * Idempotent via a marker in the Setting singleton:
 *   - MIGRATION_DROP_LEGACY_PERMISSION_FIELDS_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/12-migrate-drop-legacy-permission-fields.ts
 *   Prod: node database/migrations/12-migrate-drop-legacy-permission-fields.js
 */

import type { Db } from 'mongodb'

import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Limpeza de campos legados de permissão'

const MIGRATED_FILTER = {
  permissions: { $exists: true, $ne: null },
} as const

class MigrateDropLegacyPermissionFields {
  static async dropLegacyFields(
    db: Db,
  ): Promise<{ tables: number; fields: number }> {
    const tables = db.collection('tables')
    const fields = db.collection('fields')

    const tablesResult = await tables.updateMany(MIGRATED_FILTER, {
      $unset: { visibility: '', collaboration: '', administrators: '' },
    })

    const fieldsResult = await fields.updateMany(MIGRATED_FILTER, {
      $unset: {
        showInList: '',
        showInForm: '',
        showInDetail: '',
      },
    })

    return {
      tables: tablesResult.modifiedCount,
      fields: fieldsResult.modifiedCount,
    }
  }
}

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_DROP_LEGACY_PERMISSION_FIELDS_AT',
  async run({ db }): Promise<string> {
    const result = await MigrateDropLegacyPermissionFields.dropLegacyFields(db)

    return `${result.tables} tabelas e ${result.fields} campos limpos`
  },
})
