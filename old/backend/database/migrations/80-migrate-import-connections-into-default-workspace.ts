/**
 * Migration: stamps the import connections with the default workspace.
 *
 * The connection keeps the source installation's credential and was global: registered
 * in one workspace, it was reachable from any other (F7-09, decision #52). It becomes
 * scoped like the plan and the job that use it. Without the stamp, the old
 * connections would be left with `workspace: null`, visible only in the installation plane;
 * the stamp takes them to the default workspace, as 49 did with the jobs.
 *
 * Expand, migrate, contract: this migration only writes the field, which the old
 * code ignores; the scope in the model comes in the next commit. A connection created
 * between the migration and the rollout of the new version is left unstamped: running again
 * with `--force` reaches it.
 *
 * Idempotent via a marker in the instance Setting:
 *   - MIGRATION_IMPORT_CONNECTIONS_DEFAULT_WORKSPACE_AT
 *
 *   Docker: runs on its own on boot (`scripts/migrate.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/80-migrate-import-connections-into-default-workspace.ts
 */

import { DefaultWorkspace } from './_shared.default-workspace'
import { MigrationRunner } from '../runners/migration-runner'

const COLLECTION = 'import-connections'

await MigrationRunner.runMigration({
  title: 'Ambiente padrão: conexões de importação',
  marker: 'MIGRATION_IMPORT_CONNECTIONS_DEFAULT_WORKSPACE_AT',
  async run({ db, logger }): Promise<string> {
    const { workspaceId } = await DefaultWorkspace.readDefaultWorkspace(db)

    if (!workspaceId) {
      return 'sem ambiente padrão: instalação nova, nada a carimbar'
    }

    const modified = await DefaultWorkspace.stampWorkspace(
      db,
      COLLECTION,
      workspaceId,
    )

    logger.item(`${COLLECTION}: ${modified}`)

    return `${modified} conexão(ões) de importação carimbada(s) com o ambiente padrão`
  },
})
