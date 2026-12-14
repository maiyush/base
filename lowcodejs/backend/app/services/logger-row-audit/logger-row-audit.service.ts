import { LOGGER_OBJECT_TYPE, RowValues } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import type { Db, Document, ObjectId } from 'mongodb'

import { DateFormat } from '#core/date-format'
import { ObjectIds } from '#repositories/shared/object-id'

/**
 * Audit fields of the RECORD referenced by a log
 * (creator/updater/createdAt/updatedAt), read from the ROW itself.
 */
export type LoggerObjectAudit = {
  readonly creator: ObjectId | null
  readonly updater: ObjectId | null
  readonly objectCreatedAt: Date | null
  readonly objectUpdatedAt: Date | null
}

export const EMPTY_OBJECT_AUDIT: LoggerObjectAudit = {
  creator: null,
  updater: null,
  objectCreatedAt: null,
  objectUpdatedAt: null,
}

/**
 * Reads a row by table slug and id, with the audit fields. The
 * caller decides where it comes from: the global hook goes through the facade store
 * (Mongo or Postgres, depending on the installation); migration 13 reads the raw
 * collection of the data database it opened itself.
 */
export type LoggerRowReader = (
  slug: string,
  id: string,
) => Promise<Document | null>

/**
 * Resolution of the audit of the ROW referenced by a log.
 *
 * The connections arrive by method parameter, not by constructor: the same
 * service is used by the hook at runtime and by migration 13, which runs as a
 * standalone script and opens its own connections.
 */
export type LoggerAuditParams = {
  readonly systemDb: Db
  readonly readRow: LoggerRowReader
  readonly object: string | null
  readonly objectId: string | null
  readonly url: string
}

const ROW_URL_PATTERN = /\/tables\/([^/]+)\/rows/

const AUDIT_PROJECTION = {
  creator: 1,
  updater: 1,
  createdAt: 1,
  updatedAt: 1,
}

/**
 * The record behind a ROW log: which table its URL names, and who created and
 * last changed the row. Apart from the `LoggerService` because it holds no
 * dependency: the migration 13 builds it by hand, as a standalone script.
 */
@Service()
export default class LoggerRowAuditService {
  private toObjectIdOrNull(value: unknown): ObjectId | null {
    if (!ObjectIds.isObjectId(value)) return null
    return ObjectIds.toObjectId(value)
  }

  // The `DateContract.parse` rule, without injecting: migration 13 builds
  // this service by hand.
  private toDateOrNull(value: unknown): Date | null {
    const given = RowValues.dateOrNull(value)
    if (given) return given
    const scalar = RowValues.scalarOrNull(value)
    if (!scalar) return null
    const date = DateFormat.readDateText(String(scalar))
    if (!date.isValid) return null
    return date.toJSDate()
  }

  /** Table slug in a URL following the `/tables/:slug/rows/...` pattern. */
  tableSlugFromRowUrl(url: string | null | undefined): string | null {
    if (!url) return null
    const [path = ''] = url.split('?')
    return path.match(ROW_URL_PATTERN)?.[1] ?? null
  }

  /**
   * Only resolves objects of type ROW, the only entities with CREATOR and UPDATER.
   * For TABLE, FIELD, USER, MENU and the like it returns all null.
   */
  async resolve(params: LoggerAuditParams): Promise<LoggerObjectAudit> {
    const { systemDb, readRow, object, objectId, url } = params

    if (object !== LOGGER_OBJECT_TYPE.ROW || !objectId) {
      return EMPTY_OBJECT_AUDIT
    }

    const slug = this.tableSlugFromRowUrl(url)
    if (!slug) return EMPTY_OBJECT_AUDIT

    const table = await systemDb
      .collection('tables')
      .findOne({ slug }, { projection: { _id: 1 } })
    if (!table) return EMPTY_OBJECT_AUDIT

    const _id = this.toObjectIdOrNull(objectId)
    if (!_id) return EMPTY_OBJECT_AUDIT

    // The row comes from the caller (facade store, or the migration raw
    // collection). Fallback to the system DB for installations that have not
    // migrated yet or have not dropped the dual-connection source.
    let row = await readRow(slug, String(_id))
    if (!row) {
      row = await systemDb
        .collection(slug)
        .findOne({ _id }, { projection: AUDIT_PROJECTION })
    }
    if (!row) return EMPTY_OBJECT_AUDIT

    return {
      creator: this.toObjectIdOrNull(row.creator),
      updater: this.toObjectIdOrNull(row.updater),
      objectCreatedAt: this.toDateOrNull(row.createdAt),
      objectUpdatedAt: this.toDateOrNull(row.updatedAt),
    }
  }
}
