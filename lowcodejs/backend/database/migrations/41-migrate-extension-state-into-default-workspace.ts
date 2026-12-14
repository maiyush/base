/**
 * Migration: splits the extension record into catalog (installation) + state
 * (workspace).
 *
 * `enabled`, `tableScope` and `tableSettings` were written on the extension
 * document itself, which belongs to the installation. That had three effects: enabling
 * an extension in workspace A enabled it in all; `tableScope.tableIds` and the
 * `tableSettings` keys held ids of `Table`, which is scoped, so read from B they
 * pointed to a nonexistent table and revealed A's ids; and there was no way for a
 * customer to configure a plugin without configuring the neighbor's.
 *
 * What the operator already decided belongs to the **default workspace**: it was the
 * only one that existed when they decided. After the move, the field in the catalog
 * means **factory default**, and goes back to the new-installation value:
 * `enabled` only for the `core` package, scope `all` and no setting. A workspace
 * created from then on is born with that default, and not with the neighbor's
 * configuration.
 *
 * Idempotent via a marker in the instance Setting:
 *   - MIGRATION_EXTENSION_STATE_DEFAULT_WORKSPACE_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/41-migrate-extension-state-into-default-workspace.ts
 *   Prod: node database/migrations/41-migrate-extension-state-into-default-workspace.js
 */

import { DefaultWorkspace } from './_shared.default-workspace'
import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Extensões: estado por ambiente'

type ExtensionDocument = {
  _id: unknown
  pkg?: string
  enabled?: boolean
  tableScope?: { mode?: string; tableIds?: string[] }
  tableSettings?: Record<string, unknown>
}

const FACTORY_TABLE_SCOPE = { mode: 'all', tableIds: [] }

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_EXTENSION_STATE_DEFAULT_WORKSPACE_AT',
  async run({ db, logger }): Promise<string> {
    const { workspaceId } = await DefaultWorkspace.readDefaultWorkspace(db)

    if (!workspaceId) {
      return 'sem ambiente padrão: instalação nova, nada a mover'
    }

    const extensions = db.collection<ExtensionDocument>('extensions')
    const states = db.collection('extension-workspace-states')

    const now = new Date()
    let moved = 0

    for await (const extension of extensions.find({})) {
      const result = await states.updateOne(
        { workspace: workspaceId, extension: extension._id },
        {
          $setOnInsert: {
            workspace: workspaceId,
            extension: extension._id,
            enabled: extension.enabled ?? false,
            tableScope: extension.tableScope ?? FACTORY_TABLE_SCOPE,
            tableSettings: extension.tableSettings ?? {},
            trashed: false,
            trashedAt: null,
            createdAt: now,
            updatedAt: now,
          },
        },
        { upsert: true },
      )

      if (result.upsertedCount > 0) moved += 1

      // The catalog goes back to the factory default. `core` ships with the
      // platform and is born enabled; the rest is born disabled, the same rule as
      // the loader's `enabledOnInsert`.
      await extensions.updateOne(
        { _id: extension._id },
        {
          $set: {
            enabled: extension.pkg === 'core',
            tableScope: FACTORY_TABLE_SCOPE,
            tableSettings: {},
            updatedAt: now,
          },
        },
      )
    }

    logger.item(`${moved} extensão(ões) com estado movido para o padrão`)

    return `${moved} extensão(ões) separada(s) em catálogo + estado do ambiente`
  },
})
