/**
 * Migration: stamps the error history with the default workspace.
 *
 * `models/error-log.ts` was left without the `ScopedCollection` scope, unlike its
 * sibling `models/logger.ts`. The effect was that the errors screen inside workspace A
 * listed the URL, payload and stack of requests from any workspace.
 *
 * With the plugin applied, the old records would be left with `workspace: null`, that
 * is, visible only in the installation plane, and not where the requests actually
 * ran. The stamp takes them to the default workspace, exactly as
 * migration 37 did with `logs` and the other scoped collections.
 *
 * Idempotent via a marker in the instance Setting:
 *   - MIGRATION_ERROR_LOGS_DEFAULT_WORKSPACE_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/42-migrate-error-logs-into-default-workspace.ts
 *   Prod: node database/migrations/42-migrate-error-logs-into-default-workspace.js
 */

import { DefaultWorkspace } from './_shared.default-workspace'
import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Ambiente padrão: histórico de erros'

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_ERROR_LOGS_DEFAULT_WORKSPACE_AT',
  async run({ db, logger }): Promise<string> {
    const { workspaceId } = await DefaultWorkspace.readDefaultWorkspace(db)

    if (!workspaceId) {
      return 'sem ambiente padrão: instalação nova, nada a carimbar'
    }

    const modified = await DefaultWorkspace.stampWorkspace(
      db,
      'error_logs',
      workspaceId,
      {
        upsert: false,
      },
    )

    logger.item(`${modified} registro(s) em error_logs`)

    return `${modified} erro(s) carimbado(s) com o ambiente padrão`
  },
})
