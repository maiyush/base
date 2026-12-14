import { SearchPattern } from '@lowcodejs/shared'
import type { Logger, JsonObject } from '@lowcodejs/shared'

import { DatePeriodMatch } from '#repositories/shared/date-period'
import { MemoryOrder } from '#repositories/shared/memory-order'

import type {
  LogSortDirection,
  LoggerAuditCriteria,
  LoggerAuditPageCriteria,
  LoggerAuditStats,
  LoggerEntry,
} from './logger.repository'
import { LoggerRepository } from './logger.repository'

/** An entry as the memory keeps it: users by id, the stamp of the append. */
type LoggerRow = {
  readonly id: string
  readonly url: string
  readonly user: string | null
  readonly action: Logger['action']
  readonly object: NonNullable<Logger['object']>
  readonly object_id: string | null
  readonly content: JsonObject | null
  readonly creator: string | null
  readonly updater: string | null
  readonly objectCreatedAt: Date | null
  readonly objectUpdatedAt: Date | null
  readonly createdAt: Date
}

/**
 * `LoggerRepository` over a `Map`, for the unit specs (`domain.md` §5.3).
 * Every write and read goes through `structuredClone`, so a spec never changes
 * the "database" by reference. The users stay ids: there is no user to load,
 * so the response brings `user`, `creator` and `updater` as `null`. `clock`
 * stamps `createdAt`, as the Mongo stamp does with the server time.
 */
export class LoggerMemoryRepository extends LoggerRepository {
  private readonly rows = new Map<string, LoggerRow>()
  private sequence = 0

  constructor(private readonly clock: () => Date = (): Date => new Date()) {
    super()
  }

  async append(entry: LoggerEntry): Promise<void> {
    this.sequence += 1
    const id = this.sequence.toString(16).padStart(24, '0')
    this.rows.set(
      id,
      structuredClone({
        id,
        url: entry.url,
        user: entry.user,
        action: entry.action,
        object: entry.object,
        object_id: entry.object_id,
        content: entry.content,
        creator: entry.creator ?? null,
        updater: entry.updater ?? null,
        objectCreatedAt: entry.objectCreatedAt ?? null,
        objectUpdatedAt: entry.objectUpdatedAt ?? null,
        createdAt: this.clock(),
      }),
    )
  }

  async detail(id: string): Promise<Logger | null> {
    const row = this.rows.get(id)
    if (!row) return null
    return this.view(row)
  }

  async pageMatching(page: LoggerAuditPageCriteria): Promise<Logger[]> {
    let sort: Readonly<Record<string, LogSortDirection>> = {
      createdAt: 'desc',
    }
    if (Object.keys(page.sort).length > 0) sort = page.sort

    const rows = this.matching(page.criteria).sort((a, b) =>
      MemoryOrder.compare(a, b, sort, (row, path) => this.valueAt(row, path)),
    )
    return rows
      .slice(page.skip, page.skip + page.limit)
      .map((row) => this.view(row))
  }

  async countMatching(criteria: LoggerAuditCriteria): Promise<number> {
    return this.matching(criteria).length
  }

  async stats(
    criteria: LoggerAuditCriteria,
    since: Date,
  ): Promise<LoggerAuditStats> {
    const rows = this.matching(criteria)
    const byAction: Record<string, number> = {}
    for (const row of rows)
      byAction[row.action] = (byAction[row.action] ?? 0) + 1

    return {
      total: rows.length,
      today: rows.filter((row) => row.createdAt >= since).length,
      byAction,
    }
  }

  private matching(criteria: LoggerAuditCriteria): LoggerRow[] {
    let pattern: RegExp | null = null
    if (criteria.search)
      pattern = new RegExp(SearchPattern.normalize(criteria.search), 'i')

    return [...this.rows.values()].filter((row) => {
      if (!this.actionAllowed(criteria, row.action)) return false
      if (criteria.objects.length > 0 && !criteria.objects.includes(row.object))
        return false
      if (
        criteria.users.length > 0 &&
        (!row.user || !criteria.users.includes(row.user))
      )
        return false
      if (!DatePeriodMatch.contains(criteria.period, row.createdAt))
        return false
      if (
        criteria.objectId &&
        !(row.object_id ?? '').split(',').includes(criteria.objectId)
      )
        return false
      if (!pattern) return true
      const searched = [row.url, row.object_id, row.action, row.object]
      return searched.some((value) => value !== null && pattern.test(value))
    })
  }

  private actionAllowed(
    criteria: LoggerAuditCriteria,
    action: string,
  ): boolean {
    if (!criteria.actions) return true
    const listed = criteria.actions.actions.includes(action)
    if (criteria.actions.kind === 'only') return listed
    return !listed
  }

  private valueAt(row: LoggerRow, path: string): string | number {
    const VALUES: Record<string, string | number> = {
      createdAt: row.createdAt.getTime(),
      user: row.user ?? '',
      action: row.action,
      object: row.object,
      object_id: row.object_id ?? '',
      url: row.url,
    }
    return VALUES[path] ?? ''
  }

  private view(row: LoggerRow): Logger {
    const state = structuredClone(row)
    return {
      _id: state.id,
      url: state.url,
      user: null,
      action: state.action,
      object: state.object,
      object_id: state.object_id,
      content: state.content,
      creator: null,
      updater: null,
      objectCreatedAt: state.objectCreatedAt,
      objectUpdatedAt: state.objectUpdatedAt,
      createdAt: state.createdAt,
      updatedAt: state.createdAt,
      trashed: false,
      trashedAt: null,
    }
  }
}
