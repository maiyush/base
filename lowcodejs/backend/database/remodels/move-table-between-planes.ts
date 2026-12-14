/**
 * One-off remodel (MANUAL, outside the boot): moves a low-code table **between the
 * default workspace and the installation plane**, in both directions.
 *
 * It exists because of the apps catalog (`core/modules/repository`). The direction
 * switched once, and it is worth recording both whys:
 *
 *  - `--to=installation` (the original behavior): the consumer fetched the
 *    catalog at `GET <REPOSITORY_URL>/tables/apps/rows/paginated`, **without** the
 *    `x-workspace` header — it would have no way to know the slug of a workspace of the
 *    central, and pinning one would break every customer installation the day the
 *    central renamed it. Without the header the request falls into the installation plane, which
 *    filters `workspace: null`; a table inside a workspace returned
 *    `TABLE_NOT_FOUND`.
 *  - `--to=workspace` (the **default** today): the catalog read left the row route
 *    and became a dedicated endpoint (`GET /e/core/repository/catalog`,
 *    `repository-publish.use-case.ts`), which enters the default workspace on its
 *    own. With that the table goes back to the workspace, where the operator can
 *    edit it through the UI — from inside a workspace the `/tables/apps` screen 404ed
 *    when the table was in the installation, because the UI always sends the tab's active
 *    workspace. And, more importantly, `Storage` is a scoped model: with the read
 *    happening inside the workspace, the attachment populate now reaches the
 *    package.
 *
 * **It is not a boot migration on purpose.** A migration would run on every
 * customer installation, and any customer with a table of the same slug would have
 * their table yanked out of place without asking. The choice is per installation, and that is
 * why it lives here.
 *
 * What it moves (the scoped collections the table occupies):
 *  1. `tables`: the table document.
 *  2. `fields`: all its fields, including the group ones.
 *  3. `storage`: the attachments referenced by the rows' `FILE` fields — without
 *     that the populate does not reach them from the other side and the file `url` vanishes from the
 *     response.
 *
 * What it does **not** move, and why:
 *  - the dynamic collection of the rows: the installation plane uses its own
 *    `DB_DATA_DATABASE`, which is the same `dataDatabase` as the default workspace. The
 *    records are already in the right place, in both directions.
 *  - the files on disk/S3: the default workspace inherited an empty `storagePrefix`,
 *    the same as the installation's, so the key of each file stays valid.
 *  - menu items pointing to the table: a menu belongs to the workspace. They are only
 *    reported; delete them through the UI if you want.
 *  - relationships (definitions and links) and reactions/ratings: they live in their own
 *    scoped collections. A table that has any of them is **refused**
 *    -- moving only the table would leave them in the old plane.
 *
 * That is why the script **refuses** any workspace that is not the default one, in both
 * directions: outside it `dataDatabase` and `storagePrefix` differ, and moving would require
 * copying the collection and the files — another problem, with another risk.
 *
 * It is destructive (rewrites scope) and requires a backup. So:
 *  - dry-run by default: only analyzes and prints the plan (no writes);
 *  - `--apply` writes, and requires `--i-have-backup`;
 *  - `--table=<slug>` is required;
 *  - `--to=workspace|installation` picks the destination (default `workspace`).
 *  - Idempotent: the 2nd run finds the table already at the destination and becomes a no-op. No marker
 *    (a human decision per installation).
 *
 * Usage:
 *   node --import @swc-node/register/esm-register database/remodels/move-table-between-planes.ts --table=apps
 *   node --import @swc-node/register/esm-register database/remodels/move-table-between-planes.ts --table=apps --apply --i-have-backup
 *   node --import @swc-node/register/esm-register database/remodels/move-table-between-planes.ts --table=apps --to=installation --apply --i-have-backup
 *
 * Environment variables required:
 *   DATABASE_URL     - MongoDB connection string
 *   DB_DATABASE      - System database name (tables, fields, storage, menus)
 *   DB_DATA_DATABASE - Data database name (dynamic row collections)
 */

import { FIELD_TYPE } from '@lowcodejs/shared'
import type { RowCollectionDocument } from '@lowcodejs/shared'
import { ObjectId } from 'mongodb'

import { MigrationRunner } from '../runners/migration-runner'
import { RemodelRunner } from '../runners/remodel-runner'
import { TaskLogger } from '../runners/task-logger'

const TITLE = 'Mover tabela entre o ambiente padrao e a instalacao'

type Plane = 'workspace' | 'installation'

type Args = {
  readonly apply: boolean
  readonly haveBackup: boolean
  readonly table: string | null
  readonly to: Plane
}

type TableGroup = {
  fields?: ObjectId[]
}

type TableDoc = {
  _id: ObjectId
  slug: string
  name?: string
  workspace?: ObjectId | null
  fields?: ObjectId[]
  groups?: TableGroup[]
}

type WorkspaceDoc = {
  _id: ObjectId
  slug: string
  isDefault?: boolean
  dataDatabase: string
  storagePrefix?: string
}

class MoveTableBetweenPlanes {
  static parseArgs(argv: readonly string[]): Args {
    let to: Plane = 'workspace'

    for (const arg of argv) {
      if (arg === '--to=installation') to = 'installation'
      if (arg === '--to=workspace') to = 'workspace'
    }

    return {
      ...RemodelRunner.remodelFlags(argv),
      table: RemodelRunner.argValue(argv, 'table'),
      to,
    }
  }

  /**
   * Ids of the table's fields, from its document.
   *
   * **`Field` has no back-ref to `Table`.** The `table` that exists in the field
   * schema is inside the `relationship` sub-document, and points to the **target** table
   * of a relationship — not to the field's owner. The real link is the other side:
   * `table.fields[]` and `table.groups[].fields[]`.
   *
   * A previous version of this script moved fields with
   * `updateMany({ table: table._id })`, which matches **zero** documents. It went by without
   * symptoms while the catalog table was born directly in the destination plane (the
   * move was a no-op), and showed up on the first real move: the table arrived in the
   * workspace and the fields were left behind, so the screen opened with no field at all.
   */
  static collectFieldIds(table: TableDoc): ObjectId[] {
    const byId = new Map<string, ObjectId>()

    for (const id of table.fields ?? []) byId.set(String(id), id)

    // A group field does not show up in `table.fields`; it lives in the group.
    for (const group of table.groups ?? []) {
      for (const id of group.fields ?? []) byId.set(String(id), id)
    }

    return [...byId.values()]
  }

  /** Storage ids referenced by the FILE fields of the table's rows. */
  static collectStorageIds(
    rows: ReadonlyArray<RowCollectionDocument>,
    fileSlugs: readonly string[],
  ): Set<string> {
    const ids = new Set<string>()

    for (const row of rows) {
      for (const slug of fileSlugs) {
        const value = row[slug]
        if (!Array.isArray(value)) continue
        for (const item of value) {
          if (item === null || item === undefined) continue
          ids.add(String(item))
        }
      }
    }

    return ids
  }

  /**
   * The default workspace is the only accepted destination/source: it is the only one whose
   * `dataDatabase` is the installation's `DB_DATA_DATABASE` and whose `storagePrefix` is
   * empty, which keeps the dynamic collection and the key of each file
   * valid without copying anything.
   */
  static assertDefaultWorkspace(
    workspace: WorkspaceDoc,
    installationDataDatabase: string,
    logger: TaskLogger,
  ): void {
    const sameDatabase = workspace.dataDatabase === installationDataDatabase
    const emptyPrefix = !workspace.storagePrefix

    if (sameDatabase && emptyPrefix) return

    logger.failed(
      `O ambiente "${workspace.slug}" não é o padrão ` +
        `(dataDatabase="${workspace.dataDatabase}", storagePrefix="${workspace.storagePrefix ?? ''}"). ` +
        'Mover de/para lá exigiria copiar a collection dinâmica e os arquivos — este script não faz isso.',
    )
    process.exit(1)
  }

  static async remodel(): Promise<void> {
    const logger = new TaskLogger(TITLE)
    const args = MoveTableBetweenPlanes.parseArgs(process.argv.slice(2))

    if (!args.table) {
      logger.failed('--table=<slug> é obrigatório.')
      process.exit(1)
    }
    RemodelRunner.assertBackup(
      args,
      logger,
      'reescreve o escopo; faça backup do MongoDB antes',
    )

    const { client, systemDb, dataDb } =
      await RemodelRunner.openRemodelDatabases(logger)

    try {
      logger.running()

      const tablesCol = systemDb.collection<TableDoc>('tables')
      const fieldsCol = systemDb.collection('fields')
      const storageCol = systemDb.collection('storage')
      const menusCol = systemDb.collection('menus')
      const workspacesCol = systemDb.collection<WorkspaceDoc>('workspaces')

      // Lookup without a workspace filter: the scope is exactly what we want to find.
      const matches = await tablesCol.find({ slug: args.table }).toArray()
      const [table] = matches

      if (!table) {
        logger.failed(`Nenhuma tabela com slug "${args.table}".`)
        process.exit(1)
      }
      if (matches.length > 1) {
        logger.failed(
          `${matches.length} tabelas com slug "${args.table}" (uma por ambiente). ` +
            'Apague as que não são o catálogo antes de rodar — mover a errada é irreversível sem backup.',
        )
        process.exit(1)
      }

      // The default workspace is one of the two sides of the operation in either direction:
      // source when the destination is the installation, destination in the opposite direction.
      const defaultWorkspace = await workspacesCol.findOne({
        isDefault: true,
        trashed: { $ne: true },
      })

      if (!defaultWorkspace) {
        logger.failed(
          'Esta instalação não tem ambiente padrão (`isDefault: true`). ' +
            'Rode as migrations 36-39 (ou o seeder do ambiente padrão) antes.',
        )
        process.exit(1)
      }

      MoveTableBetweenPlanes.assertDefaultWorkspace(
        defaultWorkspace,
        dataDb.databaseName,
        logger,
      )

      let sourceLabel = `ambiente "${defaultWorkspace.slug}" (padrão)`
      let targetLabel = 'plano da instalação'
      let targetScope: ObjectId | null = null

      if (args.to === 'workspace') {
        sourceLabel = 'plano da instalação'
        targetLabel = `ambiente "${defaultWorkspace.slug}" (padrão)`
        targetScope = defaultWorkspace._id
      }

      const currentScope = table.workspace ?? null
      const tableAtTarget =
        String(currentScope ?? '') === String(targetScope ?? '')

      // The no-op looks at the table **and** the fields, not only the table. An `--apply` that moved
      // the table and left fields behind (the case of the previous version, which matched
      // fields by a `table` that does not exist in the schema) must be able to be
      // re-run to finish the job — if the check were only the table, the
      // second run would say "nothing to do" with the table without any field.
      const fieldIds = MoveTableBetweenPlanes.collectFieldIds(table)
      let fieldsPending = 0

      if (fieldIds.length > 0) {
        fieldsPending = await fieldsCol.countDocuments({
          _id: { $in: fieldIds },
          workspace: { $ne: targetScope },
        })
      }

      // What the script does not move: relationship definitions (and their
      // links) and the reactions/ratings, which live in their own scoped
      // collections and are found by the row values, not by the table. Moving only the
      // table left all that in the old plane, invisible from the new one -- the
      // relationships vanished from the screen and the reactions were zeroed. Refuses instead of
      // moving halfway.
      const relationshipsCount = await systemDb
        .collection('relationship-definitions')
        .countDocuments({
          trashed: { $ne: true },
          $or: [
            { 'source.table._id': table._id },
            { 'target.table._id': table._id },
          ],
        })
      let socialFields = 0
      if (fieldIds.length > 0) {
        socialFields = await fieldsCol.countDocuments({
          _id: { $in: fieldIds },
          type: { $in: [FIELD_TYPE.REACTION, FIELD_TYPE.EVALUATION] },
        })
      }
      if (relationshipsCount > 0 || socialFields > 0) {
        logger.failed(
          `A tabela "${args.table}" tem ${relationshipsCount} relacionamento(s) e ` +
            `${socialFields} campo(s) de reação/avaliação. O script não move ` +
            'vínculos nem reações entre planos; mover só a tabela os deixaria para trás.',
        )
        process.exit(1)
      }

      if (tableAtTarget && fieldsPending === 0) {
        logger.done(
          `A tabela "${args.table}" e os ${fieldIds.length} campo(s) dela já estão ` +
            `no ${targetLabel}. Nada a fazer.`,
        )
        return
      }

      if (tableAtTarget && fieldsPending > 0) {
        logger.item(
          `a tabela já está no ${targetLabel}, mas ${fieldsPending} campo(s) ficaram ` +
            'atrás — completando a movimentação',
        )
        sourceLabel = `${targetLabel} (parcial)`
      }

      // The source side must be exactly the other plane. A table in a
      // workspace that is not the default one falls here, and that is the case the script refuses.
      if (!tableAtTarget && args.to === 'installation' && currentScope) {
        const origin = await workspacesCol.findOne({ _id: currentScope })
        if (!origin) {
          logger.failed(
            `A tabela aponta o ambiente ${currentScope}, que não existe. Corrija o dado antes.`,
          )
          process.exit(1)
        }
        MoveTableBetweenPlanes.assertDefaultWorkspace(
          origin,
          dataDb.databaseName,
          logger,
        )
        sourceLabel = `ambiente "${origin.slug}" (padrão)`
      }

      if (!tableAtTarget && args.to === 'workspace' && currentScope) {
        const origin = await workspacesCol.findOne({ _id: currentScope })
        let originSlug = String(currentScope)
        if (origin) originSlug = origin.slug
        logger.failed(
          `A tabela "${args.table}" está no ambiente "${originSlug}", e não no plano da ` +
            'instalação. Só a instalação é origem válida para --to=workspace.',
        )
        process.exit(1)
      }

      logger.item(`tabela: "${table.name ?? table.slug}" (${args.table})`)
      logger.item(`origem: ${sourceLabel}`)
      logger.item(`destino: ${targetLabel}`)

      // Lookup by `_id`, and not by a `table` on the field — which does not exist in the
      // schema. See `collectFieldIds`.
      const fields = await fieldsCol
        .find({ _id: { $in: fieldIds } })
        .project({ slug: 1, type: 1 })
        .toArray()

      if (fields.length !== fieldIds.length) {
        logger.item(
          `atenção: a tabela referencia ${fieldIds.length} campo(s) e ${fields.length} ` +
            'existe(m) — as referências restantes já estavam órfãs.',
        )
      }

      const fileSlugs: string[] = []
      for (const field of fields) {
        if (field.type === FIELD_TYPE.FILE) fileSlugs.push(String(field.slug))
      }

      logger.item(`campos: ${fields.length} (${fileSlugs.length} do tipo FILE)`)

      // Rows live in the dynamic collection, which is already in the right database; they are
      // read only to find out which storage documents go along with the table.
      let storageIds = new Set<string>()
      let rowCount = 0

      if (fileSlugs.length > 0) {
        const rows = await dataDb
          .collection(table.slug)
          .find({})
          .project(Object.fromEntries(fileSlugs.map((slug) => [slug, 1])))
          .toArray()

        rowCount = rows.length
        storageIds = MoveTableBetweenPlanes.collectStorageIds(rows, fileSlugs)
      }

      logger.item(`registros varridos: ${rowCount}`)
      logger.item(`anexos a mover: ${storageIds.size}`)

      // A menu belongs to the workspace and does not follow the table in either direction.
      const menuCount = await menusCol.countDocuments({ table: table._id })

      if (menuCount > 0) {
        logger.item(
          `atenção: ${menuCount} item(ns) de menu apontam esta tabela e podem ficar ` +
            'órfãos — menu é do ambiente e não acompanha. Confira pela UI.',
        )
      }

      if (!args.apply) {
        logger.done(
          'Dry-run: nada foi escrito. Rode de novo com --apply --i-have-backup.',
        )
        return
      }

      const movedTable = await tablesCol.updateOne(
        { _id: table._id },
        { $set: { workspace: targetScope } },
      )

      let movedFields = { modifiedCount: 0 }
      if (fieldIds.length > 0) {
        movedFields = await fieldsCol.updateMany(
          { _id: { $in: fieldIds } },
          { $set: { workspace: targetScope } },
        )
      }

      let movedStorage = 0
      if (storageIds.size > 0) {
        const objectIds = [...storageIds].map((id) => new ObjectId(id))
        const result = await storageCol.updateMany(
          { _id: { $in: objectIds } },
          { $set: { workspace: targetScope } },
        )
        movedStorage = result.modifiedCount
      }

      logger.item(`tabelas: ${movedTable.modifiedCount}`)
      logger.item(`campos: ${movedFields.modifiedCount}`)
      logger.item(`anexos: ${movedStorage}`)

      if (args.to === 'workspace') {
        logger.done(
          `"${args.table}" agora vive no ambiente "${defaultWorkspace.slug}". ` +
            'Confira com: curl -s "<URL_DA_API>/e/core/repository/catalog"',
        )
        return
      }

      logger.done(
        `"${args.table}" agora responde no plano da instalação. ` +
          'Confira com: curl -s "<URL_DA_API>/tables/' +
          args.table +
          '/rows/paginated?perPage=1"',
      )
    } finally {
      await client.close()
    }
  }
}

try {
  await MoveTableBetweenPlanes.remodel()
} catch (error) {
  MigrationRunner.reportMigrationFailure(TITLE, error)
}
