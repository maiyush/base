/**
 * Migration: backfill of the `validations` array in existing Field docs.
 *
 * The field validation layer (`services/field/field-validation/`) adds the
 * `validations: [{ rule, config }]` property to the Field. This migration ensures
 * the `[]` default on documents that still lack it. It does not overwrite
 * existing values. The (legacy) `format` keeps validating; that is why we do NOT
 * derive rules from it (avoids double validation); new rules are added by the
 * user through the UI.
 *
 * Idempotent via a marker in the Setting singleton:
 *   - MIGRATION_FIELD_VALIDATIONS_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/19-migrate-field-validations.ts
 *   Prod: node database/migrations/19-migrate-field-validations.js
 */

import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Validações de campo'

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_FIELD_VALIDATIONS_AT',
  async run({ db }): Promise<string> {
    const result = await MigrationRunner.backfillMissing(
      db.collection('fields'),
      { validations: { $exists: false } },
      { $set: { validations: [] } },
    )

    return `${result.updated} de ${result.total} campos atualizados`
  },
})
