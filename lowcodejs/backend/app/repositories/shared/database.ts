import { MongoClient, type Db, type MongoClientOptions } from 'mongodb'
import { Pool } from 'pg'

import { TenantScope } from '#core/tenant-scope'

/**
 * The only `MongoClient` of the process, and the two database names it
 * serves: the system one (native models) and the data one (dynamic collections,
 * one variant per environment).
 */
export type DatabaseHandle = {
  readonly client: MongoClient
  readonly systemName: string
  readonly dataName: string
}

/**
 * The process connections: the `MongoClient` and the `pg` pool of the dynamic
 * tables. Whoever opens registers here — the kernel's `@fastify/mongodb` and
 * `@fastify/postgres` plugins, or the standalone one of script, migration, seeder
 * and test suite — and whoever opened closes. Persistence mechanics
 * (`backend-fastify.md` §4): only `repositories/` (and whoever starts the process) reads it.
 */
export class Database {
  /**
   * The options with which **every** `MongoClient` of this project opens — the kernel one,
   * the standalone one of script and test, the migration one and the remodel one.
   *
   * `ignoreUndefined`: Mongoose discarded an `undefined` key from every update and
   * insert; the driver, without this, stores `null` — and `$set: { name: payload.name }`
   * with the field omitted from the body would erase the name.
   */
  static readonly CLIENT_OPTIONS: MongoClientOptions = { ignoreUndefined: true }

  private static handle: DatabaseHandle | null = null

  /**
   * The `pg` pool of the dynamic tables, when the installation has
   * `DATA_POSTGRES_URL`. `null` means "this installation has no Postgres",
   * and not an error.
   */
  private static postgres: Pool | null = null

  /**
   * Whoever opened the client registers it here. There are two possible owners, never both
   * at the same time: the kernel's `@fastify/mongodb` plugin, or
   * `openStandaloneClient()` for script, migration, seeder and test suite.
   */
  static bindDatabase(next: DatabaseHandle): void {
    Database.handle = next
  }

  /** The client already opened by someone, or `null` if nobody opened it yet. */
  static boundDatabase(): DatabaseHandle | null {
    return Database.handle
  }

  static requireDatabase(): DatabaseHandle {
    if (!Database.handle) {
      throw new Error(
        'Banco nao inicializado: registre o plugin no kernel ou chame openStandaloneClient().',
      )
    }
    return Database.handle
  }

  /** The system database. */
  static systemDb(this: void): Db {
    const bound = Database.requireDatabase()
    return bound.client.db(bound.systemName)
  }

  /**
   * The data database of the **current workspace**. The name comes from the scope
   * (`AsyncLocalStorage`), and `currentDataDatabase()` throws outside a scope:
   * fail-closed.
   */
  static dataDb(this: void): Db {
    const bound = Database.requireDatabase()
    return bound.client.db(TenantScope.currentDataDatabase() ?? bound.dataName)
  }

  /**
   * The `DATABASE_URL` with the system database in the **path**.
   *
   * The driver only has one public way to know the client's default database: the
   * URL path (`dbName` as an option exists at runtime, but not in the type). And it is
   * that default that `client.db()` without arguments returns; without this the system
   * connection would point to the database written in the `.env` URL,
   * which is not always `DB_DATABASE` — in the e2e suite it never is.
   *
   * Regex, and not `new URL()`: WHATWG does not accept the host list of a
   * replica set (`h1:27017,h2:27017`). The query (`authSource`) is preserved.
   *
   * The error message does **not** repeat the received value. The format documented
   * by the driver is `mongodb://[usuario:senha@]host[:porta][/db][?opcoes]`, that
   * is, the database credential travels inside the URL itself; interpolating it here
   * sent user and password to the process stdout, which usually goes to an
   * aggregator that many more people read than those who have access to `.env`. What the
   * operator needs to fix it is the variable name and the expected shape, and both
   * stay in the message.
   */
  static withDatabase(url: string, name: string): string {
    const match = url.match(
      /^(mongodb(?:\+srv)?:\/\/[^/?]+)(?:\/[^?]*)?(\?.*)?$/,
    )
    if (!match) {
      throw new Error(
        'DATABASE_URL nao e uma URL do MongoDB: esperado ' +
          'mongodb://[usuario:senha@]host[:porta][/database][?opcoes] ' +
          '(ou mongodb+srv://...). O valor recebido fica fora desta mensagem ' +
          'porque a credencial do banco viaja dentro dele.',
      )
    }
    return `${match[1]}/${name}${match[2] ?? ''}`
  }

  /** Opens the client outside the kernel, with the system database in the URL path. */
  static async openStandaloneClient(input: {
    readonly url: string
    readonly systemName: string
    readonly dataName: string
  }): Promise<DatabaseHandle> {
    const client = await MongoClient.connect(
      Database.withDatabase(input.url, input.systemName),
      Database.CLIENT_OPTIONS,
    )
    const next = {
      client,
      systemName: input.systemName,
      dataName: input.dataName,
    }
    Database.bindDatabase(next)
    return next
  }

  /**
   * The standalone one with the `.env` names: it is what script, seeder and remodel use
   * (the e2e suite opens its own, in isolated databases).
   */
  static async openStandaloneClientFromEnv(): Promise<DatabaseHandle> {
    // A late import on purpose: `start/env.ts` validates the whole environment when
    // imported (and throws if a variable is missing), and migration and remodel — which
    // only need `CLIENT_OPTIONS` from here — run with the minimal `.env`.
    // The `#start/env` alias holds here because it is a `package.json` subpath import,
    // which Node resolves at runtime in `build/` too (tsup copies the file);
    // a `tsconfig` alias would not be rewritten by tsup inside `import()`.
    const { Env } = await import('#start/env')
    const opened = await Database.openStandaloneClient({
      url: Env.DATABASE_URL,
      systemName: Env.DB_DATABASE,
      dataName: Env.DB_DATA_DATABASE,
    })
    // The Postgres pool goes along when the installation has it: seeder, remodel and
    // script that go through a table use-case need it as much as
    // Mongo, and each one remembering to open both was the defect.
    if (Env.DATA_POSTGRES_URL)
      Database.openStandalonePostgres(Env.DATA_POSTGRES_URL)
    return opened
  }

  /**
   * Closes the standalone client (and the Postgres pool, if it was opened along) and
   * forgets the handles. No-op if nothing was opened.
   */
  static async closeStandaloneClient(): Promise<void> {
    await Database.closeStandalonePostgres()
    if (!Database.handle) return
    const { client } = Database.handle
    Database.handle = null
    await client.close()
  }

  static bindPostgres(next: Pool | null): void {
    Database.postgres = next
  }

  /** The already opened pool, or `null` if the installation has no Postgres. */
  static boundPostgres(): Pool | null {
    return Database.postgres
  }

  /** The pool, or an error: for whoever only makes sense with Postgres on. */
  static requirePostgres(): Pool {
    if (!Database.postgres) {
      throw new Error(
        'Postgres nao configurado: defina DATA_POSTGRES_URL (o wizard so oferece Postgres com o pool aberto).',
      )
    }
    return Database.postgres
  }

  /** Opens the pool outside the kernel (script, test). Reuses whatever is already open. */
  static openStandalonePostgres(connectionString: string): Pool {
    if (Database.postgres) return Database.postgres
    const pool = new Pool({ connectionString })
    Database.bindPostgres(pool)
    return pool
  }

  /** Closes the standalone pool and forgets the handle. No-op if nothing was opened. */
  static async closeStandalonePostgres(): Promise<void> {
    if (!Database.postgres) return
    const pool = Database.postgres
    Database.postgres = null
    await pool.end()
  }
}
