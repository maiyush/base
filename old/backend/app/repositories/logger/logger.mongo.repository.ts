import { SearchPattern } from '@lowcodejs/shared'
import type { Logger, QueryFilter, QueryValue } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import type { Document, WithId } from 'mongodb'

import { LOGGER_MODEL } from '#models/logger'
import { USER_MODEL } from '#models/user'
import { Database } from '#repositories/shared/database'
import { DatePeriodMatch } from '#repositories/shared/date-period'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { USER_REF_PROJECTION, RefLoader } from '#repositories/shared/ref-loader'
import { ScopedCollection } from '#repositories/shared/scoped-collection'

import type {
  LoggerActionScope,
  LoggerAuditCriteria,
  LoggerAuditPageCriteria,
  LoggerAuditStats,
  LoggerEntry,
} from './logger.repository'
import { LoggerRepository } from './logger.repository'

type ActionCount = { _id: string | null; count: number }

/**
 * The `logs` collection of the current workspace. Private to the repository:
 * nothing outside sees the collection (`backend-fastify.md` §4).
 */
class LoggerDocuments extends MongoDocuments<Logger> {
  constructor() {
    super(Database.systemDb, LOGGER_MODEL)
  }

  /**
   * The author of the action and the creator/updater pair of the referenced
   * record, as the schema's `pre(/^find/)` loaded them. The user belongs to
   * the installation: the collection is not scoped, and the definition is
   * enough to read it.
   */
  override async hydrate(docs: WithId<Document>[]): Promise<void> {
    const users = new ScopedCollection(Database.systemDb, USER_MODEL)
    for (const path of ['user', 'creator', 'updater']) {
      await RefLoader.loadRefs(docs, path, users, USER_REF_PROJECTION)
    }
  }
}

@Service()
export default class LoggerMongoRepository extends LoggerRepository {
  private readonly documents = new LoggerDocuments()

  private collection(): ScopedCollection {
    return this.documents.collection()
  }

  async append(entry: LoggerEntry): Promise<void> {
    await this.collection().insertOne({ ...entry })
  }

  async detail(id: string): Promise<Logger | null> {
    return this.documents.read({ _id: id })
  }

  async pageMatching(page: LoggerAuditPageCriteria): Promise<Logger[]> {
    let sort: Record<string, 1 | -1 | 'asc' | 'desc'> = { createdAt: -1 }
    if (Object.keys(page.sort).length > 0) sort = { ...page.sort }

    return this.documents.list(this.filter(page.criteria), {
      sort,
      skip: page.skip,
      limit: page.limit,
    })
  }

  async countMatching(criteria: LoggerAuditCriteria): Promise<number> {
    return this.collection().countDocuments(this.filter(criteria))
  }

  async stats(
    criteria: LoggerAuditCriteria,
    since: Date,
  ): Promise<LoggerAuditStats> {
    const where = this.filter(criteria)
    const collection = this.collection()

    const total = await collection.countDocuments(where)

    // `$and` instead of touching the filter's `createdAt`: the interval of the
    // screen (`date-from`/`date-to`) still holds, and "today" is a slice of it.
    const today = await collection.countDocuments({
      $and: [where, { createdAt: { $gte: since } }],
    })

    const groups = await collection
      .aggregate<ActionCount>([
        { $match: where },
        { $group: { _id: '$action', count: { $sum: 1 } } },
      ])
      .toArray()

    const byAction: Record<string, number> = {}
    for (const group of groups) {
      if (!group._id) continue
      byAction[group._id] = group.count
    }

    return { total, today, byAction }
  }

  private filter(criteria: LoggerAuditCriteria): QueryFilter {
    const where: QueryFilter = {}

    if (criteria.actions) where.action = this.actionFilter(criteria.actions)

    if (criteria.objects.length > 0)
      where.object = { $in: [...criteria.objects] }

    if (criteria.users.length > 0) where.user = { $in: [...criteria.users] }

    const createdAt = DatePeriodMatch.range(criteria.period)
    if (createdAt) where.createdAt = createdAt

    if (criteria.objectId)
      where.object_id = { $regex: this.objectIdPattern(criteria.objectId) }

    if (criteria.search) {
      const term = SearchPattern.normalize(criteria.search)

      where.$or = [
        { url: { $regex: term, $options: 'i' } },
        { object_id: { $regex: term, $options: 'i' } },
        { action: { $regex: term, $options: 'i' } },
        { object: { $regex: term, $options: 'i' } },
      ]
    }

    return where
  }

  /** The id alone or as one item of the comma list of a bulk operation. */
  private objectIdPattern(id: string): string {
    return `^(?:.*,)?${SearchPattern.escape(id)}(?:,.*)?$`
  }

  /** One key only (`action`): the setting never overrides the screen's filter. */
  private actionFilter(scope: LoggerActionScope): QueryValue {
    if (scope.kind === 'only') return { $in: [...scope.actions] }
    return { $nin: [...scope.actions] }
  }
}
