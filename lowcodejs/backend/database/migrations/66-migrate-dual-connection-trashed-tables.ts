/**
 * Copies to the data database the rows of the tables that were in the trash
 * when 01 ran.
 *
 * 01 (`dual-connection`) copied the dynamic collections from the system database
 * to the data database, but only those of the tables **outside** the trash
 * (`trashed: { $ne: true }`). A table that was in the trash that day
 * was left without a collection at the destination: restored later, it opens empty -- its rows
 * remain in the system database, where nothing reads anymore.
 *
 * They remain there even after 01's `--drop-source`, which skips the same
 * tables. That is what makes the repair possible: for each table in the trash
 * whose collection exists in the system database and has **nothing** at the destination, the
 * rows are copied. A destination with a document is already someone's data (the table was
 * restored and used): it stays as is.
 *
 * A collection with a system model name (a table with slug `users`, for
 * example) is never touched: there the system database holds something else.
 *
 * In batches through the cursor, and not `toArray`: the collection can be large.
 *
 * Does not edit 01: an applied migration does not change, it is fixed with another one.
 * Idempotent: only copies to an empty destination; a duplicate `_id` is ignored.
 *
 *   Docker: runs on its own on boot (`docker-entry-point.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/66-migrate-dual-connection-trashed-tables.ts
 */
import type { Document } from 'mongodb'

import { MODEL_REGISTRY } from '#core/define-model'
import { DiRegistry } from '#core/di-registry'
import { WriteRefusalError } from '#core/write-refusal'

import { MigrationRunner } from '../runners/migration-runner'

const BATCH = 1000

class MigrateDualConnectionTrashedTables {
  /**
   * The collections the system database holds per model: they are never rows.
   * Comes from the model registry, loaded by the DI scanner (which imports the
   * core and extension services, and with them the models): the regex over
   * `app/models/` left out the extension models and the second model of
   * the same file.
   */
  static async systemCollectionNames(): Promise<Set<string>> {
    await DiRegistry.registerDependencies()
    const names = new Set<string>()
    for (const definition of MODEL_REGISTRY.values()) {
      names.add(definition.collection)
    }
    return names
  }
}

await MigrationRunner.runMigration({
  title: 'Rows das tabelas que estavam na lixeira na 01',
  marker: 'MIGRATION_DUAL_CONNECTION_TRASHED_AT',
  withDataConnection: true,
  async run({ db, dataDb, dataDbOf, logger }): Promise<string> {
    if (!dataDb) return 'sem conexão de dados'

    const reserved =
      await MigrateDualConnectionTrashedTables.systemCollectionNames()
    const tables = await db
      .collection<{ slug?: unknown; workspace?: unknown }>('tables')
      .find({ trashed: true }, { projection: { slug: 1, workspace: 1 } })
      .toArray()
    let copied = 0
    let rows = 0

    for (const table of tables) {
      const { slug } = table
      if (typeof slug !== 'string' || slug.length === 0) continue
      if (reserved.has(slug)) continue

      const source = await db.listCollections({ name: slug }).hasNext()
      if (!source) continue

      const target = await dataDbOf(table)
      if (!target) continue
      if ((await target.collection(slug).estimatedDocumentCount()) > 0) continue

      let batch: Array<Document> = []
      let inserted = 0
      const flush = async (): Promise<void> => {
        if (batch.length === 0) return
        try {
          const result = await target
            .collection(slug)
            .insertMany(batch, { ordered: false })
          inserted += result.insertedCount
        } catch (error) {
          if (!WriteRefusalError.isDuplicateKey(error)) throw error
        }
        batch = []
      }

      for await (const doc of db.collection(slug).find()) {
        batch.push(doc)
        if (batch.length >= BATCH) await flush()
      }
      await flush()

      if (inserted === 0) continue
      copied += 1
      rows += inserted
      logger.item(`${slug}: ${inserted} row(s) copiada(s)`)
    }

    if (copied === 0) return 'nenhuma tabela da lixeira a recuperar'
    return `${copied} tabela(s), ${rows} row(s) copiada(s)`
  },
})
