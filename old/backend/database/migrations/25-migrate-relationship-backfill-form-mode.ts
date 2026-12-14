/**
 * Migration: backfill of formMode='manage' on N:N mirror fields.
 *
 * RELATIONSHIP fields with multiple=true whose mirror (mirror.multiple=true)
 * is also multiple must have formMode='manage' so that the
 * RelationshipRowsInline component is rendered on the target table.
 *
 * Marker: MIGRATION_RELATIONSHIP_FORM_MODE_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/25-migrate-relationship-backfill-form-mode.ts
 *   Prod: node database/migrations/25-migrate-relationship-backfill-form-mode.js
 */

import type { Db } from 'mongodb'

import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Backfill formMode=manage em campos espelho N:N'

class MigrateRelationshipBackfillFormMode {
  static async backfillFormMode(db: Db): Promise<{ updated: number }> {
    const fields = db.collection('fields')

    const result = await fields.updateMany(
      {
        type: 'RELATIONSHIP',
        multiple: true,
        'relationship.mirror.multiple': true,
        $or: [
          { 'relationship.formMode': { $ne: 'manage' } },
          { 'relationship.formMode': { $exists: false } },
        ],
      },
      { $set: { 'relationship.formMode': 'manage' } },
    )

    return { updated: result.modifiedCount }
  }
}

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_RELATIONSHIP_FORM_MODE_AT',
  async run({ db }): Promise<string> {
    const result =
      await MigrateRelationshipBackfillFormMode.backfillFormMode(db)

    return `${result.updated} campo(s) espelho N:N atualizados`
  },
})
