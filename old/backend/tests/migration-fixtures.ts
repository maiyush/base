import { execFile } from 'node:child_process'
import { resolve } from 'node:path'
import { promisify } from 'node:util'

import type { Document } from 'mongodb'

import { Database } from '#repositories/shared/database'
import { Env } from '#start/env'

const run = promisify(execFile)

const BACKEND_ROOT = resolve(import.meta.dirname, '..')

export type MigrationScriptResult = {
  code: number
  stdout: string
  stderr: string
}

export class MigrationScriptHelper {
  /**
   * Writes the installation Setting (`workspace: null`) the migration reads,
   * replacing whatever is there. `useIsolatedDatabases` already upserts that
   * document with `DATA_DRIVER: 'postgres'` when the suite runs on Postgres;
   * a spec that inserted a second one left the migration reading the
   * harness's, without the spec's fields, and 13 specs failed only on
   * Postgres (TASKS 20.35).
   */
  static async installationSetting(fields: Document = {}): Promise<void> {
    const { client, systemName } = Database.requireDatabase()
    await client
      .db(systemName)
      .collection('settings')
      .replaceOne(
        { workspace: null },
        { ...fields, workspace: null },
        { upsert: true },
      )
  }

  /**
   * Runs a boot migration **the way the boot runs it**: its own process, top-level
   * `await`, marker in the Setting and `process.exit(1)` on failure. The spec does not import
   * the file because it executes on import (and kills the vitest process if it
   * fails).
   *
   * The databases are this suite's isolated ones (`useIsolatedDatabases`), so the
   * migration sees exactly the fixture the spec wrote.
   */
  static async runMigrationScript(
    name: string,
    args: ReadonlyArray<string> = [],
  ): Promise<MigrationScriptResult> {
    const { systemName, dataName } = Database.requireDatabase()
    // The worker's own Postgres database (`useIsolatedDatabases`), not the one in
    // the env file: the low-code tables of the fixture live there.
    const postgresUrl = Database.boundPostgres()?.options.connectionString
    const file = resolve(BACKEND_ROOT, 'database', 'migrations', `${name}.ts`)

    try {
      const { stdout, stderr } = await run(
        process.execPath,
        ['--import', '@swc-node/register/esm-register', file, ...args],
        {
          cwd: BACKEND_ROOT,
          env: {
            ...Env.PROCESS_ENVIRONMENT,
            DB_DATABASE: systemName,
            DB_DATA_DATABASE: dataName,
            ...(postgresUrl && { DATA_POSTGRES_URL: postgresUrl }),
          },
          timeout: 60_000,
        },
      )
      return { code: 0, stdout, stderr }
    } catch (error) {
      if (error instanceof Error && 'stdout' in error && 'code' in error) {
        return {
          code: Number(error.code),
          stdout: String(error.stdout),
          stderr: String('stderr' in error && error.stderr),
        }
      }
      throw error
    }
  }
}
