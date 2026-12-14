import { SearchPattern } from '@lowcodejs/shared'
import type { ErrorLog as ErrorLogRecord, QueryFilter } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import type { Document, WithId } from 'mongodb'

import { ErrorLog } from '#domain/error-log/error-log.entity'
import { ERROR_LOG_MODEL } from '#models/error-log'
import { USER_MODEL } from '#models/user'
import { Database } from '#repositories/shared/database'
import { DatePeriodMatch } from '#repositories/shared/date-period'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { ObjectIds } from '#repositories/shared/object-id'
import { USER_REF_PROJECTION, RefLoader } from '#repositories/shared/ref-loader'
import { ScopedCollection } from '#repositories/shared/scoped-collection'

import type {
  ErrorLogCriteria,
  ErrorLogEntry,
  ErrorLogPageCriteria,
  ErrorLogStats,
} from './error-log.repository'
import { ErrorLogRepository } from './error-log.repository'

/**
 * The `error_logs` collection of the current workspace. Private to the
 * repository: nothing outside sees the collection (`backend-fastify.md` §4).
 * No `hydrate`: the author is loaded where the response needs it, with the
 * user projection only.
 */
class ErrorLogDocuments extends MongoDocuments<ErrorLogRecord> {
  constructor() {
    super(Database.systemDb, ERROR_LOG_MODEL)
  }
}

@Service()
export default class ErrorLogMongoRepository extends ErrorLogRepository {
  private readonly documents = new ErrorLogDocuments()

  private collection(): ScopedCollection {
    return this.documents.collection()
  }

  async append(entry: ErrorLogEntry): Promise<void> {
    await this.collection().insertOne({ ...entry })
  }

  async findById(id: string): Promise<ErrorLog | null> {
    const doc = await this.collection().findOne({ _id: id })
    if (!doc) return null
    return this.toEntity(doc)
  }

  async save(errorLog: ErrorLog): Promise<void> {
    await this.collection().updateOne(
      { _id: errorLog.id },
      this.toDocument(errorLog),
    )
  }

  async detail(id: string): Promise<ErrorLogRecord | null> {
    const doc = await this.collection().findOne({ _id: id })
    if (!doc) return null

    // Without the ref the `user` went out as a raw id, and the detail showed
    // "()" instead of the name and the e-mail.
    await this.loadAuthors([doc])
    return this.documents.entity(doc)
  }

  async pageMatching(page: ErrorLogPageCriteria): Promise<ErrorLogRecord[]> {
    let sort: Record<string, 1 | -1 | 'asc' | 'desc'> = { createdAt: -1 }
    if (Object.keys(page.sort).length > 0) sort = { ...page.sort }

    const docs = await this.collection()
      .find(this.filter(page.criteria), {
        sort,
        skip: page.skip,
        limit: page.limit,
      })
      .toArray()
    await this.loadAuthors(docs)

    return this.documents.entities(docs)
  }

  async countMatching(criteria: ErrorLogCriteria): Promise<number> {
    return this.collection().countDocuments(this.filter(criteria))
  }

  async stats(criteria: ErrorLogCriteria, since: Date): Promise<ErrorLogStats> {
    const where = this.filter(criteria)
    const collection = this.collection()

    // `$and` instead of touching the filter: the interval and the statuses
    // chosen on the screen still hold, and each card is a slice of them.
    const within = (slice: QueryFilter): QueryFilter => ({
      $and: [where, slice],
    })

    const [total, today, server, client] = await Promise.all([
      collection.countDocuments(where),
      collection.countDocuments(within({ createdAt: { $gte: since } })),
      collection.countDocuments(within({ statusCode: { $gte: 500 } })),
      collection.countDocuments(
        within({ statusCode: { $gte: 400, $lt: 500 } }),
      ),
    ])

    return { total, today, server, client }
  }

  /**
   * The screen shows only the author's name and e-mail: the projection keeps
   * the rest of the user (password hash included) out of the response.
   */
  private async loadAuthors(docs: WithId<Document>[]): Promise<void> {
    const users = new ScopedCollection(Database.systemDb, USER_MODEL)
    await RefLoader.loadRefs(docs, 'user', users, USER_REF_PROJECTION)
  }

  private filter(criteria: ErrorLogCriteria): QueryFilter {
    // Nothing anonymous: leaves out any log without a user (legacy entries
    // written before the hook required an authenticated user included).
    const where: QueryFilter = { user: { $ne: null } }

    if (criteria.statuses.length > 0)
      where.statusCode = { $in: [...criteria.statuses] }

    if (criteria.search) {
      where.message = {
        $regex: SearchPattern.escape(criteria.search),
        $options: 'i',
      }
    }

    const createdAt = DatePeriodMatch.range(criteria.period)
    if (createdAt) where.createdAt = createdAt

    // Absent = all. Open includes legacy entries without the field
    // (`$ne: true`).
    if (criteria.resolved === true) where.resolved = true
    if (criteria.resolved === false) where.resolved = { $ne: true }

    return where
  }

  private toEntity(doc: WithId<Document>): ErrorLog {
    const item = this.documents.entity(doc)
    return ErrorLog.restore({
      id: item._id,
      statusCode: item.statusCode,
      message: item.message,
      cause: item.cause,
      method: item.method,
      url: item.url,
      user: ObjectIds.idOfOrNull(item.user),
      errors: item.errors,
      resolved: item.resolved,
      resolvedAt: item.resolvedAt,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    })
  }

  /** Only the resolution is written: the failure itself never changes. */
  private toDocument(errorLog: ErrorLog): Document {
    const state = errorLog.snapshot()
    return { resolved: state.resolved, resolvedAt: state.resolvedAt }
  }
}
