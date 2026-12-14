import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'

import { parse } from 'dotenv'
import Redis from 'ioredis'
import { MongoClient } from 'mongodb'
import { Client } from 'pg'
import type { TestProject } from 'vitest/node'

import { DatabaseTarget } from '#core/database-target'

/**
 * Vitest `globalSetup` of the e2e and import suites: runs once, before any worker and
 * before the first connection (_doc-lib/vitest.md#config/globalsetup,
 * https://vitest.dev/config/globalsetup).
 *
 * - Aborts the run if a `DATABASE_URL` of the env files points off this machine
 *   (`backend.md` §7, `DECISIONS.md` #242). Each file is checked on its own, so a
 *   later file cannot hide the address of an earlier one.
 * - Hands the workers the id of this run (`project.provide`): every database, Redis
 *   namespace and Postgres database of a worker is `<run>_w<id>`, so workers and
 *   two runs side by side never share state (`tooling.md` §10.6, `tests/worker-fixtures.ts`).
 * - With `TEST_DATA_DRIVER=postgres`, creates the base database once; each worker
 *   clones it (`CREATE DATABASE … TEMPLATE`, `tests/database-lifecycle-fixtures.ts`).
 * - The teardown drops what the run created: Mongo databases, Postgres databases and
 *   the Redis keys of its namespaces.
 */
const ENV_FILES = ['.env.test', '.env.test.local', '.env.test.import']

/** The environment a worker of `project` sees: its env files, then the shell. */
function testEnv(project: TestProject): Record<string, string | undefined> {
  // `.env.test.import` belongs to the import suite: it points `DATABASE_URL` at
  // the import target.
  const files = ENV_FILES.filter(
    (file) => project.name === 'import' || file !== '.env.test.import',
  )
  const env: Record<string, string | undefined> = {}
  for (const file of files) {
    if (existsSync(file)) Object.assign(env, parse(readFileSync(file)))
  }
  return { ...env, ...process.env }
}

function refuseRemoteDatabases(): void {
  for (const file of ENV_FILES) {
    if (!existsSync(file)) continue
    const url = parse(readFileSync(file)).DATABASE_URL
    if (url === undefined) continue
    const refusal = DatabaseTarget.refusal(url, `suite de teste (${file})`)
    if (refusal !== null) throw new Error(refusal)
  }
  const fromShell = process.env.DATABASE_URL
  if (fromShell === undefined) return
  const refusal = DatabaseTarget.refusal(fromShell, 'suite de teste (shell)')
  if (refusal !== null) throw new Error(refusal)
}

/** The Postgres base of the run, cloned by each worker. */
export function postgresBaseName(runId: string): string {
  return `test_base_${runId}`
}

/** `url` with `database` in the path (a `postgres://` URL). */
export function postgresUrlFor(url: string, database: string): string {
  const parsed = new URL(url)
  parsed.pathname = `/${database}`
  return parsed.toString()
}

async function onPostgres(
  url: string,
  run: (client: Client) => Promise<void>,
): Promise<void> {
  const client = new Client({ connectionString: url })
  await client.connect()
  try {
    await run(client)
  } finally {
    await client.end()
  }
}

async function dropRun(
  runId: string,
  env: Record<string, string | undefined>,
): Promise<void> {
  const marker = `_${runId}_w`
  const mongoUrl = env.DATABASE_URL
  if (mongoUrl) {
    const client = await MongoClient.connect(mongoUrl)
    try {
      const { databases } = await client.db().admin().listDatabases({
        nameOnly: true,
      })
      for (const { name } of databases) {
        if (name.includes(marker)) await client.db(name).dropDatabase()
      }
    } finally {
      await client.close()
    }
  }

  const postgresUrl = env.DATA_POSTGRES_URL
  if (env.TEST_DATA_DRIVER === 'postgres' && postgresUrl) {
    await onPostgres(postgresUrl, async (client) => {
      const { rows } = await client.query<{ datname: string }>(
        'SELECT datname FROM pg_database WHERE datname LIKE $1 OR datname = $2',
        [`%${marker}%`, postgresBaseName(runId)],
      )
      for (const { datname } of rows) {
        await client.query(
          `DROP DATABASE IF EXISTS "${datname.replace(/"/g, '""')}" WITH (FORCE)`,
        )
      }
    })
  }

  const redisUrl = env.REDIS_URL
  if (redisUrl) {
    const redis = new Redis(redisUrl, { lazyConnect: true })
    try {
      await redis.connect()
      const keys = await redis.keys(`lowcodejs:test:${runId}_w*`)
      if (keys.length > 0) await redis.del(keys)
    } finally {
      redis.disconnect()
    }
  }
}

export async function setup(
  project: TestProject,
): Promise<() => Promise<void>> {
  refuseRemoteDatabases()

  const runId = randomBytes(4).toString('hex')
  project.provide('testRunId', runId)

  const env = testEnv(project)
  const postgresUrl = env.DATA_POSTGRES_URL
  if (env.TEST_DATA_DRIVER === 'postgres' && postgresUrl) {
    // No migration on the Postgres side: the low-code tables are born per
    // workspace schema. The base is what a worker clones, untouched by anyone,
    // which `TEMPLATE` requires (no open connection to it).
    await onPostgres(postgresUrl, async (client) => {
      await client.query(`CREATE DATABASE "${postgresBaseName(runId)}"`)
    })
  }

  return () => dropRun(runId, env)
}
