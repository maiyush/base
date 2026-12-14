/**
 * Rebuilds the `_schema` of the table that owns the FK of a 1:N/1:1 relationship created
 * before the 2.29 fix, and removes the list that was written into that FK.
 *
 * The RELATIONSHIP field entered the table before materialization gave it
 * `relationshipId`/`side`; without them the path was written as a list, and the
 * `_schema` was not rebuilt afterwards. In Postgres the FK became a list column
 * (`[id]`) and the mirror side came out empty; in both drivers the row without a link
 * was left with `[]` and `excludeLinked` counted it as taken. The
 * `materialize` now rebuilds the schema; this migration repairs what already existed
 * by the same schema refresh the materialization does (`Table.schemaRefresh`, written
 * by the `TableRepository` and recompiled by `RowRepository.sync`; in Postgres the model's `open()`
 * converts the column) and then rewrites, through the API's `RowCollection`,
 * the FK's list value: `[id]` becomes `id`, `[]` becomes `null`.
 *
 * Both drivers (`DATA_DRIVER` mongo or postgres), in each workspace
 * (installation + each workspace), like 83.
 *
 * Idempotent: a table with the right schema is not rebuilt, and a row whose FK is already a
 * single value stays out of the write. A table in error leaves the marker pending.
 *
 *   Docker: runs in the post-deploy command (`scripts/migrate.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/85-migrate-rebuild-relationship-fk-schema.ts
 */
import 'reflect-metadata'

import {
  FIELD_TYPE,
  RELATIONSHIP_STORAGE,
  RelationshipStorage,
} from '@lowcodejs/shared'
import type { Field, Table } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'

import { DiRegistry } from '#core/di-registry'
import { TenantScope } from '#core/tenant-scope'
import { Table as TableEntity } from '#domain/table/table.entity'
import RowMongoRepository from '#repositories/row/row.mongo.repository'
import type { RowRepository } from '#repositories/row/row.repository'
import { Database } from '#repositories/shared/database'
import { ObjectIds } from '#repositories/shared/object-id'
import TableMongoRepository from '#repositories/table/table.mongo.repository'
import type { TableRepository } from '#repositories/table/table.repository'
import WorkspaceMongoRepository from '#repositories/workspace/workspace.mongo.repository'
import type { WorkspaceRepository } from '#repositories/workspace/workspace.repository'

import { MigrationRunner } from '../runners/migration-runner'
import type { TaskLogger } from '../runners/task-logger'

/** Read batch, the same as the other migrations that sweep rows. */

type Count = { tables: number; rows: number; failed: number }

class RebuildRelationshipFkSchema {
  /** The table fields that hold the FK (OWNS_FK role). */
  static fkFields(table: Table): Field[] {
    return (table.fields ?? []).filter(
      (field) =>
        field.type === FIELD_TYPE.RELATIONSHIP &&
        field.trashed !== true &&
        RelationshipStorage.roleOfField(field) === RELATIONSHIP_STORAGE.OWNS_FK,
    )
  }

  /** The FK written as a list in `_schema` (the shape before 2.29). */
  static isStale(table: Table, fields: Field[]): boolean {
    return fields.some((field) => Array.isArray(table._schema?.[field.slug]))
  }

  /** Rewrites the rows' list FK; returns how many changed. */
  static async unwrapRows(table: Table, fields: Field[]): Promise<number> {
    const modelBuilder = getInstanceByToken<RowRepository>(RowMongoRepository)
    return modelBuilder.rewriteRows(table, (row) => {
      const set: Record<string, string | null> = {}
      for (const field of fields) {
        const value: unknown = row[field.slug]
        if (!Array.isArray(value)) continue
        set[field.slug] = ObjectIds.idOfOrNull(value[0])
      }
      if (Object.keys(set).length === 0) return null
      return set
    })
  }

  static async migrateScope(logger: TaskLogger): Promise<Count> {
    const tables = getInstanceByToken<TableRepository>(TableMongoRepository)
    const rows = getInstanceByToken<RowRepository>(RowMongoRepository)
    const count: Count = { tables: 0, rows: 0, failed: 0 }

    for (const listed of await tables.listActive()) {
      const fields = RebuildRelationshipFkSchema.fkFields(listed)
      if (fields.length === 0) continue
      try {
        let table = listed
        if (RebuildRelationshipFkSchema.isStale(table, fields)) {
          const fresh = await tables.detail(table._id)
          if (fresh) {
            const written = await tables.writeFieldLayout(
              fresh._id,
              TableEntity.schemaRefresh(fresh),
            )
            if (written) await rows.sync(written)
          }
          const refreshed = await tables.activeDetail(table._id)
          if (refreshed) table = refreshed
          count.tables += 1
        }
        const changed = await RebuildRelationshipFkSchema.unwrapRows(
          table,
          fields,
        )
        if (changed > 0) logger.item(`${table.slug}: ${changed} row(s)`)
        count.rows += changed
      } catch (error) {
        logger.failed(`tabela "${listed.slug}": ${String(error)}`)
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
        RebuildRelationshipFkSchema.migrateScope(logger),
      )
      for (const workspace of active) {
        const count = await TenantScope.runWithWorkspaceScope(
          workspace.plane(),
          () => RebuildRelationshipFkSchema.migrateScope(logger),
        )
        total.tables += count.tables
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
  title: 'Schema da FK de relacionamento refeito (1:N e 1:1)',
  marker: 'MIGRATION_RELATIONSHIP_FK_SCHEMA_AT',
  async run({ logger }) {
    const total = await RebuildRelationshipFkSchema.migrate(logger)
    const summary = `${total.tables} tabela(s) refeita(s), ${total.rows} row(s) com a FK fora da lista`
    // A table in error leaves the marker pending: the next deploy tries again.
    if (total.failed > 0)
      return {
        summary: `${summary}, ${total.failed} tabela(s) com erro (ver acima)`,
        keepPending: true,
      }
    return summary
  },
})
