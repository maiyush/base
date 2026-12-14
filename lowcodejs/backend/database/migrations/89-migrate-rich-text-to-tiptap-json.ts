/**
 * Legacy rich text (Markdown with HTML islands, and older HTML) becomes the
 * Tiptap JSON document the editor stores (6.54, decision #59), in the four
 * carriers of `RichTextWalker`: the rows (root and `FIELD_GROUP`),
 * `fields.htmlContent`, `tables.description` and `menus.html`.
 *
 * Rollback: there is no `down`. The original text is not kept, so going back
 * is restoring the backup of `docs/ARCHITECTURE.md` §9.2, step 1.
 *
 * Expand, migrate, contract (`backend.md` §4.13):
 *   - expand: already in place -- the editor writes JSON, and every reader
 *     (`RichText.toPlainText` in `shared/`, the screen through
 *     `RichTextSchema.fromMarkdown`) takes both formats;
 *   - migrate: this migration. The conversion is `RichTextSchema.toDocument`
 *     from `shared/`, with the editor's own extension list
 *     (_doc-lib/tiptap.md#api/utilities/html,
 *     https://tiptap.dev/docs/editor/api/utilities/html), so it keeps exactly
 *     what the editor keeps;
 *   - contract: a later version drops the legacy branch of the readers, once
 *     every installation ran this one.
 *
 * `@tiptap/markdown` reads the HTML islands (formatted image, mention, color)
 * with `window.DOMParser`; without one it keeps them as literal text. Node has
 * no `window`, so the run lends it a virtual one (`happy-dom`, the same DOM
 * `@tiptap/html` uses on the server) and takes it back at the end.
 *
 * Rows go through the `RowRepository` (`rewriteRows`), so both data drivers
 * (`DATA_DRIVER` mongo or postgres) are covered, for the installation and each
 * workspace, as in 83.
 *
 * Idempotent: a value that already is a document stays out of the write
 * (`toDocument` returns `null`), and the marker is only written with no table
 * in error.
 *
 *   Docker: runs in the post-deploy command (`scripts/migrate.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/89-migrate-rich-text-to-tiptap-json.ts
 */
import 'reflect-metadata'

import { RichTextSchema } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { Window } from 'happy-dom'
import type { Db } from 'mongodb'

import { DiRegistry } from '#core/di-registry'
import { TenantScope } from '#core/tenant-scope'
import RowMongoRepository from '#repositories/row/row.mongo.repository'
import type { RowRepository } from '#repositories/row/row.repository'
import { Database } from '#repositories/shared/database'
import TableMongoRepository from '#repositories/table/table.mongo.repository'
import type { TableRepository } from '#repositories/table/table.repository'
import WorkspaceMongoRepository from '#repositories/workspace/workspace.mongo.repository'
import type { WorkspaceRepository } from '#repositories/workspace/workspace.repository'

import { RichTextWalker } from './_shared.rich-text-walker'
import type { RichTextTransform } from './_shared.rich-text-walker'
import { MigrationRunner } from '../runners/migration-runner'
import type { TaskLogger } from '../runners/task-logger'

type Count = {
  rows: number
  fields: number
  tables: number
  menus: number
  failed: number
}

const toDocument: RichTextTransform = (value) =>
  RichTextSchema.toDocument(value)

class RichTextToTiptapJson {
  static async migrateScope(logger: TaskLogger, count: Count): Promise<void> {
    const tables = getInstanceByToken<TableRepository>(TableMongoRepository)
    const rows = getInstanceByToken<RowRepository>(RowMongoRepository)

    for (const table of await tables.listActive()) {
      const plan = RichTextWalker.rowPlan(table)
      if (plan.root.length === 0 && plan.groups.length === 0) continue
      try {
        const changed = await rows.rewriteRows(table, (row) =>
          RichTextWalker.rewriteRow(row, plan, toDocument),
        )
        if (changed > 0) logger.item(`${table.slug}: ${changed} row(s)`)
        count.rows += changed
      } catch (error) {
        logger.failed(`tabela "${table.slug}": ${String(error)}`)
        count.failed += 1
      }
    }
  }

  static async migrate(db: Db, logger: TaskLogger): Promise<Count> {
    const count: Count = { rows: 0, fields: 0, tables: 0, menus: 0, failed: 0 }
    Object.assign(
      count,
      await RichTextWalker.walkDocuments(db, toDocument, null),
    )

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
        RichTextToTiptapJson.migrateScope(logger, count),
      )
      for (const workspace of active) {
        await TenantScope.runWithWorkspaceScope(workspace.plane(), () =>
          RichTextToTiptapJson.migrateScope(logger, count),
        )
      }
      return count
    } finally {
      await Database.closeStandaloneClient()
    }
  }

  /** Runs `work` with a virtual `window` and takes it back afterwards. */
  static async withWindow<T>(work: () => Promise<T>): Promise<T> {
    const window = new Window()
    Reflect.set(globalThis, 'window', window)
    try {
      return await work()
    } finally {
      Reflect.deleteProperty(globalThis, 'window')
      await window.happyDOM.close()
    }
  }
}

await MigrationRunner.runMigration({
  title: 'Texto rico legado (Markdown e HTML) para o JSON do Tiptap',
  marker: 'MIGRATION_RICH_TEXT_TIPTAP_JSON_AT',
  async run({ db, logger }) {
    const total = await RichTextToTiptapJson.withWindow(() =>
      RichTextToTiptapJson.migrate(db, logger),
    )
    const summary =
      `${total.rows} row(s), ${total.fields} campo(s), ` +
      `${total.tables} tabela(s), ${total.menus} menu(s) em JSON do Tiptap`
    // A table in error leaves the marker pending: the next deploy tries again.
    if (total.failed > 0)
      return {
        summary: `${summary}, ${total.failed} tabela(s) com erro (ver acima)`,
        keepPending: true,
      }
    return summary
  },
})
