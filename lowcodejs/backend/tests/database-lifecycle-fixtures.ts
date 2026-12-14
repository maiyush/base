import { DATA_DRIVER } from '@lowcodejs/shared'
import type { Document, MongoClient } from 'mongodb'
import { Client, DatabaseError } from 'pg'
import { afterAll, beforeAll, beforeEach, inject } from 'vitest'

import { Database } from '#repositories/shared/database'
import { postgresBaseName, postgresUrlFor } from '#tests/global-setup'
import { workerReuse, workerTag } from '#tests/worker-fixtures'

/**
 * The suite runs on Postgres when the shell asks (`TEST_DATA_DRIVER=postgres`,
 * `pnpm test:e2e:postgres`). It is the same suite, spec by spec: the test installation
 * is born with `DATA_DRIVER=postgres` in the instance Setting, and every
 * low-code table goes to a Postgres schema named after this run's isolated data
 * database. Without the variable nothing changes — Mongo, as it
 * always was.
 *
 * A spec green on Mongo and red here is a driver parity gap.
 */
export function postgresHarness(): boolean {
  return process.env.TEST_DATA_DRIVER === DATA_DRIVER.POSTGRES
}

/** What the worker holds open between files (`isolate: false` keeps this module). */
let opened: { readonly systemDb: string; readonly dataDb: string } | null = null

/**
 * The documents the kernel's first `ready()` left in the worker's databases (the
 * extension registry, the driver choice): the "seed saved" that every file gets back
 * after the cleanup (`tooling.md` §10.6).
 */
let seed: Map<string, Document[]> | null = null

/**
 * The client of an e2e suite, in two databases of the worker, and the cleanup at the
 * end of each file.
 *
 * It lived copied in `tests/setup.e2e.ts` and in the import suite setup. The
 * header of that one said reusing the e2e setup was impossible -- and it is, but only
 * for the **whole file**: it calls `config({ override: true })` on its own
 * import, and that would undo the `DATABASE_URL` swap the import suite
 * does. The connection life cycle does not have that problem, and it is what comes out of here.
 *
 * Each setup still loads its own `.env` before calling this function: the
 * order matters, because `DATABASE_URL` is read inside `beforeAll`.
 *
 * The databases are the worker's (`<prefix>_system_<run>_w<id>`), not the file's: in
 * the `e2e` project (`workerReuse()`) the client and the kernel stay open across the
 * files of the worker and each file ends with `deleteMany` plus the saved seed, which
 * keeps the indexes the kernel created once; in the isolated project each file ends
 * by dropping them and closing the client, as before (`architecture.md` §8,
 * `tooling.md` §10.6, _doc-lib/vitest.md#config/isolate).
 *
 * @param prefix Distinguishes the databases of each suite (`test`, `test_import`).
 */
export function useIsolatedDatabases(prefix: string): void {
  const tag = workerTag()
  const systemDb = `${prefix}_system_${tag}`
  const dataDb = `${prefix}_data_${tag}`

  beforeAll(async () => {
    if (opened) return
    // The client opens here, before the suite's `kernel.ready()`: the database
    // plugin finds it in `boundDatabase()` and uses it instead of opening another —
    // that is how the kernel sees the worker's databases.
    const databaseUrl = process.env.DATABASE_URL
    if (!databaseUrl) throw new Error('DATABASE_URL ausente no .env da suite')
    await Database.openStandaloneClient({
      url: databaseUrl,
      systemName: systemDb,
      dataName: dataDb,
    })

    if (postgresHarness()) {
      const url = process.env.DATA_POSTGRES_URL
      if (!url)
        throw new Error(
          'TEST_DATA_DRIVER=postgres exige DATA_POSTGRES_URL no .env.test',
        )
      // The worker's own Postgres database, cloned from the run's base. The
      // kernel plugin reuses the bound pool, as it does with Mongo.
      await cloneBase(url, dataDb)
      Database.openStandalonePostgres(postgresUrlFor(url, dataDb))
      await chooseDriver(systemDb, DATA_DRIVER.POSTGRES)
    }
    opened = { systemDb, dataDb }
  })

  // The driver choice is immutable on a real installation, but a spec fixture
  // deletes the whole Setting between cases; rewriting it before each case is
  // what prevents the suite from silently falling back to Mongo in the middle of the file.
  beforeEach(async () => {
    if (postgresHarness()) await chooseDriver(systemDb, DATA_DRIVER.POSTGRES)
  })

  afterAll(async () => {
    if (workerReuse()) {
      await resetWorkerDatabases(systemDb, dataDb)
      return
    }
    await dropWorkerDatabases(systemDb, dataDb)
  })
}

/**
 * Saves what the worker's databases hold right after the first `kernel.ready()`.
 * `tests/setup.e2e.ts` calls it once per worker.
 */
export async function saveWorkerSeed(): Promise<void> {
  if (seed || !opened) return
  const { client } = Database.requireDatabase()
  const saved = new Map<string, Document[]>()
  for (const name of [opened.systemDb, opened.dataDb]) {
    const db = client.db(name)
    for (const { name: collection } of await db
      .listCollections({}, { nameOnly: true })
      .toArray()) {
      saved.set(
        `${name}.${collection}`,
        await db.collection(collection).find().toArray(),
      )
    }
  }
  seed = saved
}

/** Drops the data databases of the isolated workspaces (`<dataDb>_<slug>`). */
async function dropWorkspaceDatabases(
  client: MongoClient,
  dataDb: string,
): Promise<void> {
  const { databases } = await client.db().admin().listDatabases({
    nameOnly: true,
  })
  for (const { name } of databases) {
    if (name.startsWith(`${dataDb}_`)) await client.db(name).dropDatabase()
  }
}

/** Back to the saved seed: `deleteMany` keeps the collections and their indexes. */
async function resetWorkerDatabases(
  systemDb: string,
  dataDb: string,
): Promise<void> {
  const { client } = Database.requireDatabase()
  await dropWorkspaceDatabases(client, dataDb)
  for (const name of [systemDb, dataDb]) {
    const db = client.db(name)
    for (const { name: collection } of await db
      .listCollections({}, { nameOnly: true })
      .toArray()) {
      if (collection.startsWith('system.')) continue
      await db.collection(collection).deleteMany({})
      const documents = seed?.get(`${name}.${collection}`) ?? []
      if (documents.length > 0)
        await db.collection(collection).insertMany(documents)
    }
  }
  if (postgresHarness()) await dropSchemas()
}

async function dropWorkerDatabases(
  systemDb: string,
  dataDb: string,
): Promise<void> {
  const { client } = Database.requireDatabase()
  // `finally`: a `dropDatabase` that throws cannot leave the Postgres
  // schemas nor the standalone client open for the next suite.
  try {
    await dropWorkspaceDatabases(client, dataDb)
    await client.db(dataDb).dropDatabase()
    await client.db(systemDb).dropDatabase()
  } finally {
    try {
      if (postgresHarness()) await dropSchemas()
    } finally {
      await Database.closeStandaloneClient()
      opened = null
    }
  }
}

async function chooseDriver(systemDb: string, driver: string): Promise<void> {
  const { client } = Database.requireDatabase()
  await client
    .db(systemDb)
    .collection('settings')
    .updateOne(
      { workspace: null },
      { $set: { DATA_DRIVER: driver } },
      { upsert: true },
    )
}

/** `CREATE DATABASE <worker> TEMPLATE <base>`, once per worker (`tests/global-setup.ts`). */
async function cloneBase(url: string, database: string): Promise<void> {
  const client = new Client({ connectionString: url })
  await client.connect()
  try {
    await client.query(
      `CREATE DATABASE "${database}" TEMPLATE "${postgresBaseName(inject('testRunId'))}"`,
    )
  } catch (error) {
    // 42P04 duplicate_database: an earlier file of this worker (isolated project)
    // already cloned it.
    if (!(error instanceof DatabaseError && error.code === '42P04')) throw error
  } finally {
    await client.end()
  }
}

/**
 * In Postgres every low-code table lives in a workspace schema of the worker's
 * database; dropping them all with CASCADE is the cleanup between files.
 */
async function dropSchemas(): Promise<void> {
  const pool = Database.requirePostgres()
  const { rows } = await pool.query<{ schema_name: string }>(
    `SELECT schema_name FROM information_schema.schemata
     WHERE schema_name NOT IN ('public', 'information_schema')
       AND schema_name NOT LIKE 'pg\\_%'`,
  )
  for (const { schema_name } of rows) {
    await pool.query(
      `DROP SCHEMA IF EXISTS "${schema_name.replace(/"/g, '""')}" CASCADE`,
    )
  }
}
