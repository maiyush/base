/**
 * Migration: stamps the cascade-dropdown config and drops the old unique key.
 *
 * `cascade-dropdown-config.model.ts` was left without the `ScopedCollection` scope, so
 * `cascade_dropdown_field_configs` belonged to the whole installation: the config of one
 * customer's field applied to another's field with the same slug.
 *
 * There are two steps, and the second is not optional. The unique key was
 * `(targetTableSlug, targetFieldId)`, without the workspace. Kept, two workspaces
 * with a table of the same slug — the common case, since a new workspace can be born
 * cloning another's structure — could not configure the same field, and the
 * `upsert` of `save()` would overwrite the other's config. The new compound index is
 * declared in the model definition and created by `ensureIndexes` on boot; the
 * old one must be dropped by hand, because the boot never removes an index that is not
 * declared.
 *
 * Idempotent via a marker in the instance Setting:
 *   - MIGRATION_CASCADE_DROPDOWN_DEFAULT_WORKSPACE_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/50-migrate-cascade-dropdown-config-into-default-workspace.ts
 *   Prod: node database/migrations/50-migrate-cascade-dropdown-config-into-default-workspace.js
 */

import { DefaultWorkspace } from './_shared.default-workspace'
import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Ambiente padrão: config do cascade-dropdown'

const COLLECTION = 'cascade_dropdown_field_configs'

/** Name Mongo gave to `{ targetTableSlug: 1, targetFieldId: 1 }`. */
const LEGACY_INDEX = 'targetTableSlug_1_targetFieldId_1'

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_CASCADE_DROPDOWN_DEFAULT_WORKSPACE_AT',
  async run({ db, logger }): Promise<string> {
    return DefaultWorkspace.stampAndDropLegacyIndex(db, logger, {
      collection: COLLECTION,
      legacyIndex: LEGACY_INDEX,
      messages: {
        absent: 'sem configuração de cascade-dropdown: nada a fazer',
        dropped: 'config carimbada e chave única antiga derrubada',
        alreadyGone: 'config carimbada; chave única antiga já não existia',
      },
    })
  },
})
