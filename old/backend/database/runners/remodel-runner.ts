/**
 * The skeleton of the manual remodels (`database/remodels/`): the
 * `--apply`/`--i-have-backup` flags, the value of `--name=`, the "`--apply` requires a
 * backup" guard and the raw connection to both databases. The top-level `catch` is
 * the `migration-runner`'s `reportMigrationFailure`.
 *
 * A remodel never gets a wrapper in `scripts/migrations/`: it would enter the boot
 * loop and run the destructive action without a human decision. Whoever opens the Mongo
 * data database through `openRemodelDatabases` is Mongo-only; on a Postgres
 * installation it finds no collection at all.
 */

import type { Db, MongoClient } from 'mongodb'

import type { TaskLogger } from './task-logger'

export type RemodelFlags = {
  readonly apply: boolean
  readonly haveBackup: boolean
}

export class RemodelRunner {
  /** `--apply` and `--i-have-backup` from the command line. */
  static remodelFlags(argv: readonly string[]): RemodelFlags {
    return {
      apply: argv.includes('--apply'),
      haveBackup: argv.includes('--i-have-backup'),
    }
  }

  /** The value of the last `--name=value`, or `null`. */
  static argValue(argv: readonly string[], name: string): string | null {
    const prefix = `--${name}=`
    let value: string | null = null
    for (const arg of argv) {
      if (arg.startsWith(prefix)) value = arg.slice(prefix.length)
    }
    return value
  }

  /**
   * `--apply` without `--i-have-backup` ends the process. The reason (what the script
   * destroys or rewrites) belongs to each remodel.
   */
  static assertBackup(
    flags: RemodelFlags,
    logger: TaskLogger,
    reason: string,
  ): void {
    if (!flags.apply || flags.haveBackup) return
    logger.failed(`--apply exige --i-have-backup (${reason}).`)
    process.exit(1)
  }

  /**
   * The raw client with the system database and the installation data one. The
   * `migration-runner` comes in through a dynamic import: it loads the `.env` when
   * imported, and `create-repository-apps-table` (which only uses the flags) fixes the
   * `cwd` before its own `config()`.
   */
  static async openRemodelDatabases(
    logger: TaskLogger,
  ): Promise<{ client: MongoClient; systemDb: Db; dataDb: Db }> {
    const { MigrationRunner } = await import('./migration-runner.js')
    const { client, db, dataDb } =
      await MigrationRunner.openMigrationClient(logger)
    return { client, systemDb: db, dataDb }
  }
}
