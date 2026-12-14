/**
 * Read of the SOURCE installation.
 *
 * This contract is the ONLY surface of the plugin that touches the source connection, and
 * it does not have a single write method. It is not discipline: there is no write
 * verb to call. Whoever wants to write to the source must first edit
 * this file, and the `read-only.import.spec.ts` spec fails.
 *
 * The second line of defence is the credential: in tests the source Mongo only
 * accepts a user with the `read` role (see the `import` profile of `backend/docker-compose.yml`), and the
 * server refuses insert/update/delete/drop/$out with `Unauthorized`.
 *
 * It uses neither a store nor `dataDb()`: the old version's models
 * do not exist in this process, and its schema is not ours. Only the native driver.
 */

import type { QueryFilter, RowCollectionDocument } from '@lowcodejs/shared'

import type { Translate } from '#core/i18n'

import type { SourceDescriptor } from './ir.types'

/**
 * A document read from the source installation. It is a Mongo document, and not JSON:
 * it arrives with `Date` and the `ObjectId` not yet serialized.
 */
export type SourceDocument = RowCollectionDocument

export type SourceFindOptions = {
  limit?: number
  skip?: number
  sort?: Record<string, 1 | -1>
  projection?: Record<string, 0 | 1>
}

/**
 * Read session over a source database. Returned by `open()` so that
 * url and database name do not need to travel on every call.
 */
export type SourceHandle = {
  /** Names of the existing collections. It also serves as a connectivity test. */
  listCollections(): Promise<string[]>
  countDocuments(collection: string, filter?: QueryFilter): Promise<number>
  find(
    collection: string,
    filter?: QueryFilter,
    options?: SourceFindOptions,
  ): Promise<SourceDocument[]>
  findOne(
    collection: string,
    filter?: QueryFilter,
  ): Promise<SourceDocument | null>
  /** Cursor to sweep a large collection without loading everything into memory. */
  stream(
    collection: string,
    filter?: QueryFilter,
    batchSize?: number,
  ): AsyncIterable<SourceDocument>
}

export abstract class SourceReaderContract {
  /**
   * Opens (or reuses) a read session. Fails fast when the URL
   * is wrong or the server does not answer.
   */
  abstract open(
    t: Translate,
    url: string,
    database: string,
  ): Promise<SourceHandle>

  /**
   * Session over the database where the **dynamic collections** live.
   *
   * It stays here, and not in the caller, because this is the only real difference between
   * the source versions the plugin serves: before migration 01 the
   * records lived in the system database itself. Introspection, dry-run and
   * apply all need that decision; if each one had its own copy, one
   * day the preview would read from one place and the execution from another.
   */
  abstract openData(
    t: Translate,
    source: SourceDescriptor,
  ): Promise<SourceHandle>

  /** Names of the databases visible to the credential. Empty when it cannot list. */
  abstract listDatabases(t: Translate, url: string): Promise<string[]>

  /** Closes all open source connections. */
  abstract closeAll(): Promise<void>
}
