/**
 * Syncs the Postgres schema with the low-code tables, before the
 * server starts.
 *
 * The driver already does this on demand, on the first compilation of each table
 * (`RowDriver.open`). This script anticipates it: walks the workspaces, opens each
 * table (columns, indexes, children, foreign keys) and ensures the pivot of
 * each N:N relationship. It is what a Postgres installation runs on boot, where
 * Mongo runs the migrations — and it is what makes a new deploy come up with the
 * whole schema in place, and not with the first request paying for the DDL.
 *
 * No-op when the installation is not Postgres (`DATA_DRIVER` other than
 * `postgres`, or without `DATA_POSTGRES_URL`).
 *
 *   Docker: runs in the post-deploy command (`scripts/migrate.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/postgres/sync-data-schema.ts
 */
import 'reflect-metadata'

import { format } from 'node:util'

import { DATA_DRIVER } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'

import { DiRegistry } from '#core/di-registry'
import { TenantScope } from '#core/tenant-scope'
import RelationshipDefinitionMongoRepository from '#repositories/relationship-definition/relationship-definition.mongo.repository'
import type { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import RowMongoRepository from '#repositories/row/row.mongo.repository'
import type { RowRepository } from '#repositories/row/row.repository'
import { Database } from '#repositories/shared/database'
import TableMongoRepository from '#repositories/table/table.mongo.repository'
import type { TableRepository } from '#repositories/table/table.repository'
import WorkspaceMongoRepository from '#repositories/workspace/workspace.mongo.repository'
import type { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import SettingService from '#services/setting/setting.service'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'
import { Env } from '#start/env'

import { TaskLogger } from '../runners/task-logger'

type SyncCount = { synced: number; failed: number }

class SyncDataSchema {
  static async syncWorkspace(logger: TaskLogger): Promise<SyncCount> {
    const tables = getInstanceByToken<TableRepository>(TableMongoRepository)
    const definitions = getInstanceByToken<RelationshipDefinitionRepository>(
      RelationshipDefinitionMongoRepository,
    )
    const modelBuilder = getInstanceByToken<RowRepository>(RowMongoRepository)
    const tableLifecycle = getInstanceByToken<TableLifecycleService>(
      TableLifecycleService,
    )

    const count: SyncCount = { synced: 0, failed: 0 }
    for (const table of await tables.listActive()) {
      try {
        await modelBuilder.sync(table)
        count.synced += 1
      } catch (error) {
        // A table that does not sync does not bring the boot down: the others go on,
        // and it reports its own error on the first `open()` of a request —
        // where there is someone to read and fix it.
        logger.failed(`tabela "${table.slug}": ${String(error)}`)
        count.failed += 1
      }
    }

    for (const definition of await definitions.listActive()) {
      try {
        await tableLifecycle.ensurePivot(definition)
      } catch (error) {
        logger.failed(`pivô "${definition._id}": ${String(error)}`)
        count.failed += 1
      }
    }

    return count
  }

  static async sync(): Promise<void> {
    const logger = new TaskLogger('Schema Postgres')

    if (!Env.DATA_POSTGRES_URL) {
      logger.ok('sem DATA_POSTGRES_URL — nada a sincronizar')
      return
    }

    // Opens Mongo and, with `DATA_POSTGRES_URL`, the Postgres pool along with it.
    await Database.openStandaloneClientFromEnv()
    await DiRegistry.registerDependencies()

    try {
      const setting = getInstanceByToken<SettingService>(SettingService)
      const driver = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
        setting.dataDriver(),
      )
      if (driver !== DATA_DRIVER.POSTGRES) {
        logger.ok(`instalação em ${driver ?? 'mongo'} — nada a sincronizar`)
        return
      }

      const workspaces = getInstanceByToken<WorkspaceRepository>(
        WorkspaceMongoRepository,
      )
      const active = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
        workspaces.listActive(),
      )

      // The installation plane (`workspace: null`) also has tables: a request
      // without `X-Workspace`, an MCP client, the repository `Apps`. They live in
      // `DB_DATA_DATABASE`, which no workspace in the list above points to.
      const total: SyncCount = await TenantScope.runInInstallationScope(() =>
        SyncDataSchema.syncWorkspace(logger),
      )
      for (const workspace of active) {
        const count = await TenantScope.runWithWorkspaceScope(
          workspace.plane(),
          () => SyncDataSchema.syncWorkspace(logger),
        )
        total.synced += count.synced
        total.failed += count.failed
      }

      let summary = `${total.synced} tabela(s) na instalação e em ${active.length} ambiente(s)`
      if (total.failed > 0) summary += `, ${total.failed} com erro (ver acima)`
      logger.ok(summary)
    } finally {
      await Database.closeStandaloneClient()
    }
  }
}

try {
  await SyncDataSchema.sync()
} catch (error) {
  process.stderr.write(
    `${format('[postgres] sync-data-schema falhou:', error)}\n`,
  )
  process.exit(1)
}
