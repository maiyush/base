/**
 * Migration: splits the Setting singleton into an instance document + a document of
 * the default workspace.
 *
 * The document that exists today becomes the **instance** one and keeps only the
 * Setup Wizard state, the `MIGRATION_*` markers and the storage migration
 * control. All domain configuration (branding, locale, storage, SMTP, AI,
 * upload, pagination) is **copied** to a new document of the default workspace,
 * which is the one that now serves it in the requests.
 *
 * Copy, not move: the domain fields remain in the instance document as a
 * harmless leftover. Deleting would require getting the exact list of keys right,
 * and getting it wrong would mean losing production configuration for good.
 *
 * Idempotent via a marker in the instance Setting:
 *   - MIGRATION_DEFAULT_WORKSPACE_SETTINGS_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/39-migrate-default-workspace-settings.ts
 *   Prod: node database/migrations/39-migrate-default-workspace-settings.js
 */

import { DefaultWorkspace } from './_shared.default-workspace'
import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Ambiente padrão: configurações'

/**
 * Prefixes that stay **only** on the instance. The rest of the document is workspace
 * configuration and goes down to the default workspace. `MIGRATION_` also covers
 * `MIGRATION_DEFAULT_WORKSPACE_ID`, which is a plane address and not configuration.
 */
const INSTANCE_ONLY_PREFIXES = ['SETUP_', 'MIGRATION_', 'STORAGE_MIGRATION_']

const NEVER_COPY = new Set([
  '_id',
  'workspace',
  'createdAt',
  'updatedAt',
  '__v',
])

class MigrateDefaultWorkspaceSettings {
  static isInstanceOnly(key: string): boolean {
    return INSTANCE_ONLY_PREFIXES.some((prefix) => key.startsWith(prefix))
  }
}

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_DEFAULT_WORKSPACE_SETTINGS_AT',
  async run({ db, logger }): Promise<string> {
    const settings = db.collection('settings')

    const { instance, workspaceId } =
      await DefaultWorkspace.readDefaultWorkspace(db)

    if (!workspaceId) {
      return 'sem ambiente padrão: instalação nova, nada a separar'
    }

    // The instance document is the legacy one; 36 already ensured it exists (that is
    // where it wrote the workspace id).
    if (!instance) return 'documento de instância ausente'

    const domain: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(instance)) {
      if (NEVER_COPY.has(key)) continue
      if (MigrateDefaultWorkspaceSettings.isInstanceOnly(key)) continue
      domain[key] = value
    }

    const now = new Date()

    await settings.updateOne(
      { workspace: workspaceId },
      {
        $setOnInsert: {
          ...domain,
          workspace: workspaceId,
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true },
    )

    logger.item(
      `${Object.keys(domain).length} campo(s) copiado(s) para o ambiente padrão`,
    )

    return 'configuração separada em instância + ambiente padrão'
  },
})
