/**
 * Migration: stamps the import jobs with the default workspace.
 *
 * `import-job.model.ts` was left without the `ScopedCollection` scope. The job keeps
 * `failures[]`, and each failure carries the value of the field that came from the source
 * installation: the customer's business data for whoever imported it, readable from any
 * workspace through `/jobs/:id/report`.
 *
 * With the plugin applied, the old jobs would be left with `workspace: null`, visible
 * only in the installation plane and not where the import actually ran. The stamp
 * takes them to the default workspace, as 37 did with `logs` and 42 with
 * `error_logs`.
 *
 * The plan and the source connection stay global on purpose; see
 * `import-connection.model.ts`.
 *
 * Idempotent via a marker in the instance Setting:
 *   - MIGRATION_IMPORT_JOBS_DEFAULT_WORKSPACE_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/49-migrate-import-jobs-into-default-workspace.ts
 *   Prod: node database/migrations/49-migrate-import-jobs-into-default-workspace.js
 */

import { DefaultWorkspace } from './_shared.default-workspace'
import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Ambiente padrão: jobs de importação'

const COLLECTION = 'import-jobs'

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_IMPORT_JOBS_DEFAULT_WORKSPACE_AT',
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

    return `${modified} job(s) de importação carimbado(s) com o ambiente padrão`
  },
})
