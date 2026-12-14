/**
 * Migration: backfill of `label` from a string to a per-context object.
 *
 * Fields that had `label: "some text"` (string) now have
 * `label: { list, filter, form, detail }` with the same value in every
 * context. Fields with `label: null` stay null (no custom label set).
 * Documents that already have the field as an object are ignored (idempotent).
 *
 * Marker: MIGRATION_FIELD_LABEL_TO_OBJECT_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/24-migrate-field-label-to-object.ts
 *   Prod: node database/migrations/24-migrate-field-label-to-object.js
 */

import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Label de campo: string para objeto por contexto'

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_FIELD_LABEL_TO_OBJECT_AT',
  async run({ db }): Promise<string> {
    const result = await MigrationRunner.backfillMissing(
      db.collection('fields'),
      { label: { $type: 'string' } },
      [
        {
          $set: {
            label: {
              list: '$label',
              filter: '$label',
              form: '$label',
              detail: '$label',
            },
          },
        },
      ],
    )

    return `${result.updated} de ${result.total} campos atualizados`
  },
})
