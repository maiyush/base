/**
 * The row-access default visibility levels become English
 * identifiers (8.3, `typescript.md` §12, decision #53): `INTERNO` -> `INTERNAL`,
 * `RESTRITO` -> `RESTRICTED`, `SIGILOSO` -> `CONFIDENTIAL`. `PUBLIC` already was.
 *
 * The value lives in three places, and all three change together, otherwise the guard stops
 * matching the row with the matrix:
 *   - the table settings (`tableSettings[<tabela>].visibility`: `values`,
 *     `defaultValue` and the `groupMatrix` keys), in the catalog (`extensions`)
 *     and in each workspace's state (`extension-workspace-states`);
 *   - the visibility field options (`id` and, when it is still the label the
 *     provisioner generated, the `label`);
 *   - the value written in the rows, through both data table drivers: the
 *     traversal goes through the `RowRepository`'s `RowCollection`, as in 83.
 *
 * A custom value (chosen by the operator) that is not one of the three stays as is.
 *
 * Idempotent: the second pass finds no old value, and the marker is only
 * written with no table in error.
 *
 *   Docker: runs in the post-deploy command (`scripts/migrate.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/88-migrate-row-access-levels-english.ts
 */
import 'reflect-metadata'

import { getInstanceByToken } from 'fastify-decorators'
import type { Db, Document } from 'mongodb'
import { ObjectId } from 'mongodb'

import { DiRegistry } from '#core/di-registry'
import { TenantScope } from '#core/tenant-scope'
import RowMongoRepository from '#repositories/row/row.mongo.repository'
import type { RowRepository } from '#repositories/row/row.repository'
import { Database } from '#repositories/shared/database'
import { ModelCast } from '#repositories/shared/model-cast'
import TableMongoRepository from '#repositories/table/table.mongo.repository'
import type { TableRepository } from '#repositories/table/table.repository'
import WorkspaceMongoRepository from '#repositories/workspace/workspace.mongo.repository'
import type { WorkspaceRepository } from '#repositories/workspace/workspace.repository'

import { MigrationRunner } from '../runners/migration-runner'
import type { TaskLogger } from '../runners/task-logger'

const RENAMES: Readonly<Record<string, string>> = {
  INTERNO: 'INTERNAL',
  RESTRITO: 'RESTRICTED',
  SIGILOSO: 'CONFIDENTIAL',
}

/** Read batch, the same as the other migrations that sweep rows. */

type Count = { settings: number; fields: number; rows: number; failed: number }

class RowAccessLevels {
  static rename(value: unknown): unknown {
    if (typeof value !== 'string') return value
    return RENAMES[value] ?? value
  }

  static hasOld(value: unknown): boolean {
    if (typeof value === 'string') return value in RENAMES
    if (Array.isArray(value))
      return value.some((v) => RowAccessLevels.hasOld(v))
    return false
  }

  /** The label the provisioner generates from the id (`INTERNO` -> `Interno`). */
  static defaultLabel(id: string): string {
    return id.charAt(0) + id.slice(1).toLowerCase()
  }

  /** The `visibility` with the values swapped, or `null` when nothing changes. */
  static visibility(visibility: Document): Document | null {
    const values: unknown = visibility.values
    const matrix: unknown = visibility.groupMatrix
    const touched =
      RowAccessLevels.hasOld(values) ||
      RowAccessLevels.hasOld(visibility.defaultValue) ||
      (ModelCast.isPlainObject(matrix) &&
        RowAccessLevels.hasOld(Object.keys(matrix)))
    if (!touched) return null

    const next: Document = { ...visibility }
    if (Array.isArray(values))
      next.values = values.map((each) => RowAccessLevels.rename(each))
    next.defaultValue = RowAccessLevels.rename(visibility.defaultValue)
    if (ModelCast.isPlainObject(matrix)) {
      next.groupMatrix = Object.fromEntries(
        Object.entries(matrix).map(([key, groups]) => [
          String(RowAccessLevels.rename(key)),
          groups,
        ]),
      )
    }
    return next
  }

  /** The dropdown options with the ids swapped, or `null` when nothing changes. */
  static dropdown(options: unknown): Document[] | null {
    if (!Array.isArray(options)) return null
    let changed = false
    const next = options.map((option: unknown) => {
      if (!ModelCast.isPlainObject(option)) return option
      const id = option.id
      if (typeof id !== 'string' || !(id in RENAMES)) return option
      changed = true
      const renamed = RENAMES[id] ?? id
      let label = option.label
      if (label === RowAccessLevels.defaultLabel(id))
        label = RowAccessLevels.defaultLabel(renamed)
      return { ...option, id: renamed, label }
    })
    if (!changed) return null
    return next.filter((option) => ModelCast.isPlainObject(option))
  }

  /**
   * Swaps the settings in the catalog and in the states; returns, per table id, the
   * slug of the visibility field of the tables that had an old value.
   */
  static async migrateSettings(
    db: Db,
    logger: TaskLogger,
    count: Count,
  ): Promise<Map<string, string>> {
    const plan = new Map<string, string>()
    const catalog = db.collection('extensions')
    const found = await catalog.find({ extensionId: 'row-access' }).toArray()
    const states = await db
      .collection('extension-workspace-states')
      .find({ extension: { $in: found.map((doc) => doc._id) } })
      .toArray()

    const sources = [
      ...found.map((doc) => ({ doc, collection: catalog })),
      ...states.map((doc) => ({
        doc,
        collection: db.collection('extension-workspace-states'),
      })),
    ]
    for (const { doc, collection } of sources) {
      const tableSettings: unknown = doc.tableSettings
      if (!ModelCast.isPlainObject(tableSettings)) continue
      const set: Document = {}
      for (const [tableId, settings] of Object.entries(tableSettings)) {
        if (!ModelCast.isPlainObject(settings)) continue
        const visibility = settings.visibility
        if (!ModelCast.isPlainObject(visibility)) continue
        const next = RowAccessLevels.visibility(visibility)
        if (!next) continue
        set[`tableSettings.${tableId}.visibility`] = next
        let slug = 'visibility'
        if (typeof next.fieldSlug === 'string') slug = next.fieldSlug
        plan.set(tableId, slug)
        logger.item(`tabela ${tableId}: niveis de visibilidade em ingles`)
      }
      if (Object.keys(set).length === 0) continue
      await collection.updateOne({ _id: doc._id }, { $set: set })
      count.settings += Object.keys(set).length
    }
    return plan
  }

  static async migrateScope(
    db: Db,
    plan: ReadonlyMap<string, string>,
    logger: TaskLogger,
    count: Count,
  ): Promise<void> {
    const tables = getInstanceByToken<TableRepository>(TableMongoRepository)
    const modelBuilder = getInstanceByToken<RowRepository>(RowMongoRepository)

    for (const table of await tables.listActive()) {
      const slug = plan.get(table._id)
      if (slug === undefined) continue
      try {
        const field = table.fields.find((each) => each.slug === slug)
        const dropdown = RowAccessLevels.dropdown(field?.dropdown)
        if (field && dropdown) {
          await db
            .collection('fields')
            .updateOne({ _id: new ObjectId(field._id) }, { $set: { dropdown } })
          count.fields += 1
        }

        const changed = await modelBuilder.rewriteRows(table, (row) => {
          const value: unknown = row[slug]
          if (!RowAccessLevels.hasOld(value)) return null
          let next: unknown = RowAccessLevels.rename(value)
          if (Array.isArray(value))
            next = value.map((each) => RowAccessLevels.rename(each))
          return { [slug]: next }
        })
        if (changed > 0) logger.item(`${table.slug}: ${changed} row(s)`)
        count.rows += changed
      } catch (error) {
        logger.failed(`tabela "${table.slug}": ${String(error)}`)
        count.failed += 1
      }
    }
  }

  static async migrate(db: Db, logger: TaskLogger): Promise<Count> {
    const count: Count = { settings: 0, fields: 0, rows: 0, failed: 0 }
    const plan = await RowAccessLevels.migrateSettings(db, logger, count)
    if (plan.size === 0) return count

    await Database.openStandaloneClientFromEnv()
    await DiRegistry.registerDependencies()
    try {
      const workspaces = getInstanceByToken<WorkspaceRepository>(
        WorkspaceMongoRepository,
      )
      const active = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
        workspaces.listActive(),
      )
      await TenantScope.runInInstallationScope(() =>
        RowAccessLevels.migrateScope(db, plan, logger, count),
      )
      for (const workspace of active) {
        await TenantScope.runWithWorkspaceScope(workspace.plane(), () =>
          RowAccessLevels.migrateScope(db, plan, logger, count),
        )
      }
      return count
    } finally {
      await Database.closeStandaloneClient()
    }
  }
}

await MigrationRunner.runMigration({
  title: 'Row-access: niveis de visibilidade padrao em ingles',
  marker: 'MIGRATION_ROW_ACCESS_LEVELS_ENGLISH_AT',
  async run({ db, logger }) {
    const total = await RowAccessLevels.migrate(db, logger)
    const summary =
      `${total.settings} settings, ${total.fields} campo(s), ` +
      `${total.rows} row(s) com os niveis em ingles`
    // A table in error leaves the marker pending: the next deploy tries again.
    if (total.failed > 0)
      return {
        summary: `${summary}, ${total.failed} tabela(s) com erro (ver acima)`,
        keepPending: true,
      }
    return summary
  },
})
