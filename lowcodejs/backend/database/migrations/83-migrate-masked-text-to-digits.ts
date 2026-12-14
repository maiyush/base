/**
 * CPF, CNPJ and phone are now written as digits only (6.106,
 * `tooling.md` §0.1, decision #53; reverts divergence #23, which wrote them with the
 * mask). Rewrites the masked value of the already written rows.
 *
 * Expand, migrate, contract (`backend.md` §4.13):
 *   - expand: the version that brings this migration already reads both formats -- the
 *     validator removes the mask through `.parse()` and the screen shows the digits value
 *     in the mask, and the legacy masked one as it came;
 *   - migrate: this migration, field by field, only where the value matches the whole
 *     mask (the value object's `parse`); the rest stays as is;
 *   - contract: nothing to delete. The old format stops being written by the
 *     new version itself; there is no column nor field to remove.
 *
 * Both data table drivers (`DATA_DRIVER` mongo or postgres): the
 * traversal goes through the `RowCollection` the `ModelBuilder` opens for each
 * table, the same as the API, and not through the raw Mongo collection. The workspaces
 * are walked as in `sync-data-schema` (installation + each workspace).
 *
 * Idempotent: a row already in digits stays out of the write (`rewrite` returns
 * `null`), and the marker is only written with no table in error.
 *
 *   Docker: runs in the post-deploy command (`scripts/migrate.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/83-migrate-masked-text-to-digits.ts
 */
import 'reflect-metadata'

import { getInstanceByToken } from 'fastify-decorators'

import { DiRegistry } from '#core/di-registry'
import { TenantScope } from '#core/tenant-scope'
import RowMongoRepository from '#repositories/row/row.mongo.repository'
import type { RowRepository } from '#repositories/row/row.repository'
import { Database } from '#repositories/shared/database'
import TableMongoRepository from '#repositories/table/table.mongo.repository'
import type { TableRepository } from '#repositories/table/table.repository'
import WorkspaceMongoRepository from '#repositories/workspace/workspace.mongo.repository'
import type { WorkspaceRepository } from '#repositories/workspace/workspace.repository'

import { MaskedTextRows } from './_shared.masked-text-rows'
import { MigrationRunner } from '../runners/migration-runner'
import type { TaskLogger } from '../runners/task-logger'

/** Read batch, the same as the other migrations that sweep rows. */

type Count = { rows: number; failed: number }

class MaskedTextToDigits {
  static async migrateScope(logger: TaskLogger): Promise<Count> {
    const tables = getInstanceByToken<TableRepository>(TableMongoRepository)
    const modelBuilder = getInstanceByToken<RowRepository>(RowMongoRepository)
    const count: Count = { rows: 0, failed: 0 }

    for (const table of await tables.listActive()) {
      const plan = MaskedTextRows.plan(table)
      if (MaskedTextRows.isEmpty(plan)) continue
      try {
        const changed = await modelBuilder.rewriteRows(table, (row) =>
          MaskedTextRows.rewrite(row, plan),
        )
        if (changed > 0) logger.item(`${table.slug}: ${changed} row(s)`)
        count.rows += changed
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
        MaskedTextToDigits.migrateScope(logger),
      )
      for (const workspace of active) {
        const count = await TenantScope.runWithWorkspaceScope(
          workspace.plane(),
          () => MaskedTextToDigits.migrateScope(logger),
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
  title: 'CPF, CNPJ e telefone gravados so com digitos',
  marker: 'MIGRATION_MASKED_TEXT_DIGITS_AT',
  async run({ logger }) {
    const total = await MaskedTextToDigits.migrate(logger)
    const summary = `${total.rows} row(s) sem a mascara`
    // A table in error leaves the marker pending: the next deploy tries again.
    if (total.failed > 0)
      return {
        summary: `${summary}, ${total.failed} tabela(s) com erro (ver acima)`,
        keepPending: true,
      }
    return summary
  },
})
