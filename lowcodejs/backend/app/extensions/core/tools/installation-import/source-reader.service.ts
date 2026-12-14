import { Service } from 'fastify-decorators'
import type { Db } from 'mongodb'
import { MongoClient } from 'mongodb'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import HTTPException from '#exceptions/http.exception'
import {
  HttpOutboundContract,
  OutboundRefusedError,
} from '#services/http-outbound/http-outbound.contract'
import { Env } from '#start/env'

import type { SourceDescriptor } from './ir.types'
import type {
  SourceDocument,
  SourceFindOptions,
  SourceHandle,
} from './source-reader.contract'
import { SourceReaderContract } from './source-reader.contract'

/**
 * A wrong URL cannot hold the request for 30s (the driver default): the
 * connection test route needs to answer fast.
 */
const SERVER_SELECTION_TIMEOUT_MS = 5000

const DEFAULT_STREAM_BATCH_SIZE = 500

/**
 * The client cache was a `Map` without a ceiling nor a deadline: each connection string
 * tested on the screen opened a pool that only closed at process shutdown.
 * A client idle for more than `CLIENT_IDLE_MS` closes; above `MAX_CLIENTS`,
 * the least used ones that have been idle for at least `CLIENT_BUSY_MS` close.
 * "Used" is each handle operation and each stream document, and not only the
 * opening: a long import opens once and reads for hours.
 */
const CLIENT_IDLE_MS = 15 * 60_000
const CLIENT_BUSY_MS = 60_000
const MAX_CLIENTS = 20

type CachedClient = { client: MongoClient; lastUsed: number }

/**
 * The connection string comes from the operator and only went through a scheme test
 * (`/^mongodb(\+srv)?:\/\/.+/`), which says nothing about the target. A Mongo
 * inside the network, an internal service that speaks the protocol by accident, or a
 * host that only exists to confirm that the port opened: everything passed.
 */
const SOURCE_PROTOCOLS: readonly string[] = ['mongodb:', 'mongodb+srv:']

const MONGO_SCHEME_REGEX = /^mongodb(\+srv)?:\/\//i

/**
 * Connection string options that hand the operator the host's credentials or
 * disk: machine-credential auth workflows read a service-account token or a
 * cloud identity and send it to whatever server the client authenticates to,
 * a proxy opens sockets the host guard never sees, and the TLS file options
 * read files on the API's disk. Lowercase: the driver matches keys
 * case-insensitively. Deny-list, not allow-list, so the ordinary options a
 * source already uses (authSource, replicaSet, tls, readPreference...) keep
 * working.
 */
const REFUSED_SOURCE_OPTIONS: readonly string[] = [
  'authmechanismproperties',
  'proxyhost',
  'proxyport',
  'proxyusername',
  'proxypassword',
  'tlscafile',
  'tlscertificatekeyfile',
  'tlscertificatekeyfilepassword',
  'tlscrlfile',
  'sslca',
  'sslcert',
  'sslkey',
  'sslpass',
  'sslcrl',
]

/** Password mechanisms only: the others take the credential from the host. */
const ALLOWED_AUTH_MECHANISMS: readonly string[] = [
  'SCRAM-SHA-1',
  'SCRAM-SHA-256',
]

@Service()
export default class MongoSourceReaderService implements SourceReaderContract {
  /** One client per url. The driver already pools underneath; the database is chosen in `db()`. */
  private readonly clients = new Map<string, CachedClient>()

  constructor(private readonly outbound: HttpOutboundContract) {}

  /**
   * Resolves the connection string hosts BEFORE opening the connection and rejects
   * an internal target.
   *
   * Host by host, and not the whole URL: Mongo accepts a comma-separated list
   * (`mongodb://h1:27017,h2:27017/db`), and Node's `URL` does not parse that
   * form. Passing the raw string to the helper would fail every replica set.
   *
   * Caveat for `mongodb+srv`: the real target comes from an SRV record, and not from the
   * URL host. This check covers the declared host; the SRV targets (and every
   * reconnection) go through the client's `guardedLookup`, in `connect`.
   *
   * `IMPORT_ALLOW_PRIVATE_SOURCE=true` allows an internal target, which is the
   * development case (source at `127.0.0.1`). Default false.
   */
  private async assertSourceAllowed(t: Translate, url: string): Promise<void> {
    const scheme = `${url.split('://')[0]?.toLowerCase()}:`

    const refuse = (reason: string): HTTPException =>
      HTTPException.UnprocessableEntity(
        t({ key: 'ext_core.import_source_rejected', params: { reason } }),
        'IMPORT_SOURCE_REJECTED',
        { url: reason },
      )

    if (!SOURCE_PROTOCOLS.includes(scheme)) {
      throw refuse(
        t({ key: 'ext_core.ii_source_scheme_refused', params: { scheme } }),
      )
    }

    const authority = url.replace(MONGO_SCHEME_REGEX, '').split(/[/?]/)[0] ?? ''
    // A password with `@` is necessarily percent-encoded, so the last `@` is the
    // one that separates the credential from the hosts.
    const hosts = authority
      .slice(authority.lastIndexOf('@') + 1)
      .split(',')
      .filter((host) => host.length > 0)

    if (hosts.length === 0) throw refuse(t('ext_core.ii_source_without_host'))

    const query = url.slice(url.indexOf('?') + 1)
    if (url.includes('?')) {
      for (const [key, value] of new URLSearchParams(query)) {
        const option = key.toLowerCase()
        if (REFUSED_SOURCE_OPTIONS.includes(option)) {
          throw refuse(
            t({ key: 'ext_core.ii_source_option_refused', params: { key } }),
          )
        }
        if (
          option === 'authmechanism' &&
          !ALLOWED_AUTH_MECHANISMS.includes(value.toUpperCase())
        ) {
          throw refuse(
            t({
              key: 'ext_core.ii_source_auth_refused',
              params: { mechanism: value },
            }),
          )
        }
      }
    }

    // The guard's refusal becomes the source's refusal: the same 422 as for scheme and
    // missing host, with the guard's reason.
    for (const host of hosts) {
      try {
        await this.outbound.assertOutboundUrl(`mongodb://${host}`, {
          protocols: ['mongodb:'],
          allowPrivate: Env.IMPORT_ALLOW_PRIVATE_SOURCE,
        })
      } catch (error) {
        if (error instanceof OutboundRefusedError) throw refuse(error.detail)
        throw error
      }
    }
  }

  private async connect(
    t: Translate,
    url: string,
    database: string,
  ): Promise<Db> {
    const cached = this.clients.get(url)
    if (cached) {
      cached.lastUsed = Date.now()
      return cached.client.db(database)
    }

    await this.assertSourceAllowed(t, url)
    await this.evictIdle()

    const client = new MongoClient(url, {
      serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS,
      // The check above looks at the declared host, once. The driver resolves
      // DNS again on each socket -- pool reconnection, SRV targets --, and it is
      // there that the internal target is actually refused.
      lookup: this.outbound.guardedLookup({
        allowPrivate: Env.IMPORT_ALLOW_PRIVATE_SOURCE,
      }),
    })

    try {
      await client.connect()
    } catch (error) {
      try {
        await client.close()
      } catch {
        // Conexao morta na abertura; o erro relevante e o de cima.
      }
      throw error
    }

    this.clients.set(url, { client, lastUsed: Date.now() })
    return client.db(database)
  }

  /** Closes the idle clients; see `CLIENT_IDLE_MS`. */
  private async evictIdle(): Promise<void> {
    const now = Date.now()
    const evicted: MongoClient[] = []

    for (const [url, entry] of this.clients) {
      if (now - entry.lastUsed < CLIENT_IDLE_MS) continue
      this.clients.delete(url)
      evicted.push(entry.client)
    }

    // Above the ceiling, from the least used to the most used -- but never one that
    // is still reading.
    const byUse = [...this.clients.entries()].sort(
      ([, a], [, b]) => a.lastUsed - b.lastUsed,
    )
    for (const [url, entry] of byUse) {
      if (this.clients.size < MAX_CLIENTS) break
      if (now - entry.lastUsed < CLIENT_BUSY_MS) break
      this.clients.delete(url)
      evicted.push(entry.client)
    }

    await Promise.all(evicted.map((client) => this.closeQuietly(client)))
  }

  private async closeQuietly(client: MongoClient): Promise<void> {
    try {
      await client.close()
    } catch (error) {
      logger.error(
        { err: error },
        '[installation-import > source-reader][close]',
      )
    }
  }

  private touch(url: string): void {
    const entry = this.clients.get(url)
    if (entry) entry.lastUsed = Date.now()
  }

  private async *touching(
    url: string,
    cursor: AsyncIterable<SourceDocument>,
  ): AsyncIterable<SourceDocument> {
    for await (const document of cursor) {
      this.touch(url)
      yield document
    }
  }

  /**
   * Read-only handle. The native `db` stays closed in here; nothing outside
   * this method reaches the source driver.
   */
  private buildHandle(url: string, db: Db): SourceHandle {
    return {
      listCollections: async (): Promise<string[]> => {
        this.touch(url)
        const entries = await db
          .listCollections({}, { nameOnly: true })
          .toArray()
        return entries.map((entry) => entry.name)
      },

      countDocuments: async (
        collection: string,
        filter?: SourceDocument,
      ): Promise<number> => {
        this.touch(url)
        return db.collection(collection).countDocuments(filter ?? {})
      },

      find: async (
        collection: string,
        filter?: SourceDocument,
        options?: SourceFindOptions,
      ): Promise<SourceDocument[]> => {
        this.touch(url)
        return db
          .collection(collection)
          .find(filter ?? {}, {
            limit: options?.limit,
            skip: options?.skip,
            sort: options?.sort,
            projection: options?.projection,
          })
          .toArray()
      },

      findOne: async (
        collection: string,
        filter?: SourceDocument,
      ): Promise<SourceDocument | null> => {
        this.touch(url)
        return db.collection(collection).findOne(filter ?? {})
      },

      stream: (
        collection: string,
        filter?: SourceDocument,
        batchSize?: number,
      ): AsyncIterable<SourceDocument> => {
        const cursor = db.collection(collection).find(filter ?? {}, {
          batchSize: batchSize ?? DEFAULT_STREAM_BATCH_SIZE,
        })
        return this.touching(url, cursor)
      },
    }
  }

  async open(
    t: Translate,
    url: string,
    database: string,
  ): Promise<SourceHandle> {
    return this.buildHandle(url, await this.connect(t, url, database))
  }

  async openData(
    t: Translate,
    source: SourceDescriptor,
  ): Promise<SourceHandle> {
    if (source.capabilities.hasSeparateDataDatabase && source.dataDatabase) {
      return this.open(t, source.url, source.dataDatabase)
    }

    // An installation older than migration 01: the records live along with the metadata.
    return this.open(t, source.url, source.systemDatabase)
  }

  /**
   * Depends on the `listDatabases` privilege, which a `read` credential for a single
   * database does not have. In that case it returns empty instead of blowing up: knowing the
   * databases is a UI convenience, not a requirement.
   */
  async listDatabases(t: Translate, url: string): Promise<string[]> {
    const db = await this.connect(t, url, 'admin')

    try {
      const result = await db.admin().listDatabases()
      const databases = result.databases ?? []
      return databases.map((database) => database.name)
    } catch {
      return []
    }
  }

  async closeAll(): Promise<void> {
    const open = [...this.clients.values()]
    this.clients.clear()
    await Promise.all(open.map((entry) => entry.client.close()))
  }
}
