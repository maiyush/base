/**
 * Migration: stamps the password vault with the default workspace.
 *
 * `senhas.model.ts` was left without the `ScopedCollection` scope, so `password_channels`
 * and `password_entries` belonged to the whole installation. Added to the public channel
 * (`private: false`, visible to any authenticated account) and the entries
 * listing, which returns the decrypted `secret`, an account just registered in one
 * workspace read the vault of all the others.
 *
 * With the plugin applied, the old documents would be left with `workspace: null`, that
 * is, visible only in the installation plane, and not where the vault was actually
 * used. The stamp takes them to the default workspace, as 37 did with `logs` and
 * 42 with `error_logs`.
 *
 * Idempotent via a marker in the instance Setting:
 *   - MIGRATION_SENHAS_DEFAULT_WORKSPACE_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/47-migrate-senhas-into-default-workspace.ts
 *   Prod: node database/migrations/47-migrate-senhas-into-default-workspace.js
 */

import { DefaultWorkspace } from './_shared.default-workspace'
import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Ambiente padrão: cofre de senhas'

/** The module's two collections; stamping only one would leave the vault half done. */
const COLLECTIONS = ['password_channels', 'password_entries'] as const

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_SENHAS_DEFAULT_WORKSPACE_AT',
  async run({ db, logger }): Promise<string> {
    const { workspaceId } = await DefaultWorkspace.readDefaultWorkspace(db)

    if (!workspaceId) {
      return 'sem ambiente padrão: instalação nova, nada a carimbar'
    }

    let stamped = 0

    for (const name of COLLECTIONS) {
      const modified = await DefaultWorkspace.stampWorkspace(
        db,
        name,
        workspaceId,
      )

      logger.item(`${name}: ${modified}`)
      stamped += modified
    }

    return `${stamped} documento(s) de senhas carimbado(s) com o ambiente padrão`
  },
})
