/**
 * Migration: stamps the conditional-fields config and drops the global unique.
 *
 * `conditional-fields-config.model.ts` was left without the `ScopedCollection` scope, and
 * `tableId` was `unique` for the whole installation. Both things
 * held each other up: without scope, a single line per table was coherent; with scope,
 * it decides for every customer at once.
 *
 * The new compound index (`workspace` + `tableId`) is declared in the model
 * definition and created by `ensureIndexes` on boot. The old `tableId_1` must go
 * by hand: the boot never removes an index that is not declared, and if kept it
 * would keep enforcing global uniqueness.
 *
 * Idempotent via a marker in the instance Setting:
 *   - MIGRATION_CONDITIONAL_FIELDS_DEFAULT_WORKSPACE_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/51-migrate-conditional-fields-config-into-default-workspace.ts
 *   Prod: node database/migrations/51-migrate-conditional-fields-config-into-default-workspace.js
 */

import { DefaultWorkspace } from './_shared.default-workspace'
import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Ambiente padrão: config de conditional-fields'

const COLLECTION = 'conditional_fields_configs'

/** Name Mongo gave to the `unique: true` of `tableId`. */
const LEGACY_INDEX = 'tableId_1'

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_CONDITIONAL_FIELDS_DEFAULT_WORKSPACE_AT',
  async run({ db, logger }): Promise<string> {
    return DefaultWorkspace.stampAndDropLegacyIndex(db, logger, {
      collection: COLLECTION,
      legacyIndex: LEGACY_INDEX,
      messages: {
        absent: 'sem configuração de conditional-fields: nada a fazer',
        dropped: 'config carimbada e unicidade global derrubada',
        alreadyGone: 'config carimbada; unicidade global já não existia',
      },
    })
  },
})
