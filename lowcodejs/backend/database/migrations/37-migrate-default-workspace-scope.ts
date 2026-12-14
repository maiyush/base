/**
 * Migration: stamps `workspace` on the documents that belonged to the installation.
 *
 * After 36 the installation became the default workspace, but its documents
 * remain in the installation plane (`workspace: null`, or without the field in
 * those born before the scope plugin existed). While they stay like that they
 * only show up for whoever enters the installation, and the installation is no
 * longer a navigation target.
 *
 * `{ workspace: null }` in Mongo **also** matches the document where the field
 * is missing, so a single filter covers both generations. And the same filter
 * makes the migration idempotent: after it no document of the collections
 * below has a null `workspace`, and a `--force` reprocesses nothing.
 *
 * `user-groups` is left out on purpose: the installation group is what sustains
 * instance authority (`instanceClosure`), and moving it would take the super admin
 * offline. Migration 38 **copies** the groups into the workspace and remaps the
 * references.
 *
 * Idempotent via a marker in the instance Setting:
 *   - MIGRATION_DEFAULT_WORKSPACE_SCOPE_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/37-migrate-default-workspace-scope.ts
 *   Prod: node database/migrations/37-migrate-default-workspace-scope.js
 */

import { DefaultWorkspace } from './_shared.default-workspace'
import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Ambiente padrão: escopo das collections'

/**
 * The collections with the `ScopedCollection` scope, except `user-groups` (see the
 * header). `storage` is included: the default workspace inherited the empty prefix, so
 * the files stay under the same keys.
 */
const SCOPED_COLLECTIONS = [
  'tables',
  'fields',
  'menus',
  'relationship-definitions',
  'relationship-links',
  'reactions',
  'evaluations',
  'notifications',
  'logs',
  'storage',
]

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_DEFAULT_WORKSPACE_SCOPE_AT',
  async run({ db, logger }): Promise<string> {
    const { workspaceId } = await DefaultWorkspace.readDefaultWorkspace(db)

    if (!workspaceId) {
      return 'sem ambiente padrão: instalação nova, nada a carimbar'
    }

    let stamped = 0

    for (const name of SCOPED_COLLECTIONS) {
      const modified = await DefaultWorkspace.stampWorkspace(
        db,
        name,
        workspaceId,
      )

      if (modified > 0) logger.item(`${name}: ${modified}`)

      stamped += modified
    }

    return `${stamped} documento(s) em ${SCOPED_COLLECTIONS.length} collection(s)`
  },
})
