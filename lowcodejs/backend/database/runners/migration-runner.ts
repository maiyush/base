/**
 * Skeleton of the boot migrations, the same in all of them: load the `.env`, open the
 * connection (the system one and, when the migration touches a dynamic collection, the data
 * one), read the marker in the Setting singleton, skip if already applied, run,
 * write the marker, close the connection in `finally` and report the failure (the
 * top-level `.catch()` each migration repeated).
 *
 * Runs as a standalone script, outside the kernel, the same documented loose-function
 * escape as the migrations and `TaskLogger`.
 */

import type { Collection, Db, Document, Filter, UpdateFilter } from 'mongodb'
import { MongoClient } from 'mongodb'

import { Database } from '#repositories/shared/database'
import { ObjectIds } from '#repositories/shared/object-id'
import { Env } from '#start/env'

import { TaskLogger } from './task-logger'

export type MigrationContext = {
  /** The system database (`DB_DATABASE`). */
  db: Db
  /** The same logger that prints the title, items and summary. */
  logger: TaskLogger
  /** Database of the dynamic collections **of the installation**; only with `withDataConnection`. */
  dataDb: Db | null
  /**
   * A table's data database through its workspace: each workspace has
   * its own (`workspace.dataDatabase`), and the installation `DB_DATA_DATABASE`.
   * A migration that sweeps `tables` and opens `dataDb.collection(slug)` only through the
   * installation one — the tables of the other workspaces were left out, and the
   * marker was written anyway. Only with `withDataConnection`.
   */
  dataDbOf: (table: { workspace?: unknown }) => Promise<Db | null>
  /** `--force` on the command line. */
  force: boolean
}

/**
 * Summary printed by the logger. `keepPending` leaves the marker unwritten, so the
 * migration reprocesses on the next boot (used by the relationship family
 * when a field is left pending).
 */
export type MigrationOutcome =
  string | { summary: string; keepPending?: boolean }

/**
 * Permission grants (35, 53, 55, 58), by marker. Once applied, they do not
 * re-run even with `--force`: run again, the grant gave the group back
 * the capability the operator removed later (F8-17). Their body stays as
 * is (decision #48); the runner is the one that decides.
 */
const NOT_REEXECUTABLE_MARKERS: ReadonlySet<string> = new Set([
  'MIGRATION_GRANT_MANAGE_WORKSPACE_AT',
  'MIGRATION_GRANT_TOOL_CAPABILITIES_AT',
  'MIGRATION_GRANT_PASSWORD_VAULT_AT',
  'MIGRATION_GRANT_BPM_MODELER_AT',
])

export class MigrationRunner {
  /** Does `--force` apply to the migration of these markers? */
  static forceApplies(markers: ReadonlyArray<string>, force: boolean): boolean {
    if (!force) return false
    return !markers.some((marker) => NOT_REEXECUTABLE_MARKERS.has(marker))
  }

  /**
   * The migrations' client: `DATABASE_URL` required (without it, fails and
   * `process.exit(1)`), the system database and the installation data one. One
   * client, two databases: the same design as the kernel. Exported for 01, which
   * has two markers and does not fit in `runMigration`.
   */
  static async openMigrationClient(
    logger: TaskLogger,
  ): Promise<{ client: MongoClient; db: Db; dataDb: Db }> {
    const DATABASE_URL = Env.DATABASE_URL
    const DB_DATABASE = Env.DB_DATABASE
    const DB_DATA_DATABASE = Env.DB_DATA_DATABASE

    if (!DATABASE_URL) {
      logger.failed('DATABASE_URL não configurada')
      process.exit(1)
    }

    const client = await MongoClient.connect(
      DATABASE_URL,
      Database.CLIENT_OPTIONS,
    )
    return {
      client,
      db: client.db(DB_DATABASE),
      dataDb: client.db(DB_DATA_DATABASE),
    }
  }

  static async runMigration(options: {
    title: string
    /**
     * Setting singleton field, e.g. `MIGRATION_MENU_VISIBILITY_AT`. When the
     * migration has more than one marker (re-runs with a different scope), pass the
     * list: the skip only happens with all of them present and the write sets all of them.
     */
    marker: string | string[]
    withDataConnection?: boolean
    /** Simulation (29's `--dry-run`): ignores the marker and does not write it. */
    dryRun?: boolean
    run: (context: MigrationContext) => Promise<MigrationOutcome>
  }): Promise<void> {
    const logger = new TaskLogger(options.title)
    const markers = [options.marker].flat()
    const force = MigrationRunner.forceApplies(
      markers,
      process.argv.includes('--force'),
    )

    const opened = await MigrationRunner.openMigrationClient(logger)
    const { client, db } = opened
    let dataDb: Db | null = null
    if (options.withDataConnection) dataDb = opened.dataDb

    let dataDatabases: Map<string, string> | null = null
    const dataDbOf = async (table: {
      workspace?: unknown
    }): Promise<Db | null> => {
      if (!dataDb) return null
      if (table.workspace === null || table.workspace === undefined)
        return dataDb
      if (!dataDatabases) {
        const workspaces = await db
          .collection('workspaces')
          .find({}, { projection: { dataDatabase: 1 } })
          .toArray()
        // Only the real name goes into the map: `String(undefined)` became the
        // literal database `"undefined"`, and the migration swept an empty database
        // thinking it was the workspace's. Without a name, falls back to the installation one.
        dataDatabases = new Map()
        for (const workspace of workspaces) {
          const name: unknown = workspace.dataDatabase
          if (typeof name !== 'string' || name.trim() === '') continue
          dataDatabases.set(String(workspace._id), name)
        }
      }
      const name = dataDatabases.get(
        ObjectIds.idOfOrNull(table.workspace) ?? '',
      )
      if (!name) return dataDb
      return client.db(name)
    }

    // The marker lives in the installation Setting (`workspace: null`), read raw.
    const settings =
      db.collection<Record<string, Date | null | undefined>>('settings')

    let failure: unknown = null

    try {
      const setting = await settings.findOne({ workspace: null })
      const appliedAt = setting?.[markers[0] ?? '']
      const alreadyDone = markers.every((marker) => setting?.[marker])

      if (alreadyDone && !force && !options.dryRun) {
        logger.skipped(appliedAt ?? undefined)
        return
      }

      logger.running()

      const outcome = await options.run({
        db,
        logger,
        dataDb,
        dataDbOf,
        force,
      })

      let summary = ''
      let keepPending = false
      if (typeof outcome === 'string') {
        summary = outcome
      } else {
        summary = outcome.summary
        keepPending = outcome.keepPending === true
      }

      logger.done(summary)

      if (keepPending || options.dryRun) return

      const now = new Date()
      await settings.updateOne(
        { workspace: null },
        { $set: Object.fromEntries(markers.map((marker) => [marker, now])) },
        { upsert: true },
      )
    } catch (error) {
      failure = error
    } finally {
      await client.close()
    }

    // Reports after the `finally` so the connections close before
    // `process.exit(1)`, the same the top-level `.catch()` did in the migrations.
    if (failure) MigrationRunner.reportMigrationFailure(options.title, failure)
  }

  /** Ends the process with the migrations' standard failure log. */
  static reportMigrationFailure(title: string, error: unknown): never {
    new TaskLogger(title).failed(error)
    process.exit(1)
  }

  /**
   * "Count the total and fill what is missing" backfill: the `updateMany` only runs with
   * a non-empty collection. Each migration's summary is `updated of total`.
   */
  static async backfillMissing(
    collection: Collection,
    filter: Filter<Document>,
    update: UpdateFilter<Document> | Document[],
  ): Promise<{ updated: number; total: number }> {
    const total = await collection.countDocuments()
    if (total === 0) return { updated: 0, total: 0 }

    const result = await collection.updateMany(filter, update)
    return { updated: result.modifiedCount, total }
  }
}
