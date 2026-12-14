/**
 * Does what 72 meant to: fills the null `sharedRowSlug` of the rows of
 * tables that already have a slug field (`rowSlugFieldId` or the title).
 *
 * 72 looked up the fields with a text `$in` against the ObjectId `_id` of
 * `fields`; no field matched and no row got a slug. 72 already ran and
 * is not edited (`docs/RULES.md` §2). This one reads the table through the repository (the
 * fields already come populated) and fills through the same `RowService.backfillSlugs` as the
 * friendly link: same field choice, same unique slug, and through the
 * `RowStore`, so it works under both drivers (`DATA_DRIVER` mongo or postgres),
 * in each workspace (installation + each workspace), like 85.
 *
 * Idempotent: a row with a slug is not touched. A table in error leaves the marker
 * pending.
 *
 *   Docker: runs in the post-deploy command (`scripts/migrate.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/87-migrate-backfill-row-slugs-by-field-fix.ts
 */
import 'reflect-metadata'

import { getInstanceByToken } from 'fastify-decorators'

import { DiRegistry } from '#core/di-registry'
import { TenantScope } from '#core/tenant-scope'
import { Database } from '#repositories/shared/database'
import TableMongoRepository from '#repositories/table/table.mongo.repository'
import type { TableRepository } from '#repositories/table/table.repository'
import WorkspaceMongoRepository from '#repositories/workspace/workspace.mongo.repository'
import type { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import RowService from '#services/row/row.service'

import { MigrationRunner } from '../runners/migration-runner'
import type { TaskLogger } from '../runners/task-logger'

type Count = { rows: number; failed: number }

class BackfillRowSlugsByField {
  static async migrateScope(logger: TaskLogger): Promise<Count> {
    const tables = getInstanceByToken<TableRepository>(TableMongoRepository)
    const rows = getInstanceByToken<RowService>(RowService)
    const count: Count = { rows: 0, failed: 0 }

    for (const table of await tables.listActive()) {
      try {
        const filled = await rows.backfillSlugs(table)
        if (filled > 0) logger.item(`${table.slug}: ${filled} row(s)`)
        count.rows += filled
      } catch (error) {
        logger.failed(`tabela "${table.slug}": ${String(error)}`)
        count.failed += 1
      }
    }
    return count
  }

  static async migrate(logger: TaskLogger): Promise<Count> {
    await Database.openStandaloneClientFromEnv()
    await DiRegistry.registerDependencies()
    try {
      const workspaces = getInstanceByToken<WorkspaceRepository>(
        WorkspaceMongoRepository,
      )
      const active = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
        workspaces.listActive(),
      )
      const total = await TenantScope.runInInstallationScope(() =>
        BackfillRowSlugsByField.migrateScope(logger),
      )
      for (const workspace of active) {
        const count = await TenantScope.runWithWorkspaceScope(
          workspace.plane(),
          () => BackfillRowSlugsByField.migrateScope(logger),
        )
        total.rows += count.rows
        total.failed += count.failed
      }
      return total
    } finally {
      await Database.closeStandaloneClient()
    }
  }
}

await MigrationRunner.runMigration({
  title: 'Slug amigavel das rows pelo campo de slug (correcao da 72)',
  marker: 'MIGRATION_ROW_SLUG_BY_FIELD_FIX_AT',
  async run({ logger }) {
    const total = await BackfillRowSlugsByField.migrate(logger)
    const summary = `${total.rows} row(s) com slug preenchido`
    // A table in error leaves the marker pending: the next deploy tries again.
    if (total.failed > 0)
      return {
        summary: `${summary}, ${total.failed} tabela(s) com erro (ver acima)`,
        keepPending: true,
      }
    return summary
  },
})
