import { SearchPattern } from '@lowcodejs/shared'
import type { ErrorLog as ErrorLogRecord } from '@lowcodejs/shared'

import type { ErrorLogProps } from '#domain/error-log/error-log.entity'
import { ErrorLog } from '#domain/error-log/error-log.entity'
import type { LogSortDirection } from '#repositories/logger/logger.repository'
import { DatePeriodMatch } from '#repositories/shared/date-period'
import { MemoryOrder } from '#repositories/shared/memory-order'

import type {
  ErrorLogCriteria,
  ErrorLogEntry,
  ErrorLogPageCriteria,
  ErrorLogStats,
} from './error-log.repository'
import { ErrorLogRepository } from './error-log.repository'

/**
 * `ErrorLogRepository` over a `Map`, for the unit specs (`domain.md` §5.3).
 * Every write and read goes through `structuredClone`, so a spec never changes
 * the "database" by reference. The user stays an id: there is no user to
 * load, so the response brings `user` as `null`. `clock` stamps `createdAt`
 * and `updatedAt`, as the Mongo stamp does with the server time.
 */
export class ErrorLogMemoryRepository extends ErrorLogRepository {
  private readonly rows = new Map<string, ErrorLogProps>()
  private sequence = 0

  constructor(private readonly clock: () => Date = (): Date => new Date()) {
    super()
  }

  async append(entry: ErrorLogEntry): Promise<void> {
    this.sequence += 1
    const id = this.sequence.toString(16).padStart(24, '0')
    const now = this.clock()
    this.rows.set(
      id,
      structuredClone({
        id,
        statusCode: entry.statusCode,
        message: entry.message,
        cause: entry.cause,
        method: entry.method,
        url: entry.url,
        user: entry.user,
        errors: entry.errors,
        resolved: false,
        resolvedAt: null,
        createdAt: now,
        updatedAt: now,
      }),
    )
  }

  async findById(id: string): Promise<ErrorLog | null> {
    const row = this.rows.get(id)
    if (!row) return null
    return ErrorLog.restore(structuredClone(row))
  }

  async save(errorLog: ErrorLog): Promise<void> {
    const row = this.rows.get(errorLog.id)
    if (!row) return
    const state = errorLog.snapshot()
    this.rows.set(
      errorLog.id,
      structuredClone({
        ...row,
        resolved: state.resolved,
        resolvedAt: state.resolvedAt,
        updatedAt: this.clock(),
      }),
    )
  }

  async detail(id: string): Promise<ErrorLogRecord | null> {
    const row = this.rows.get(id)
    if (!row) return null
    return this.view(row)
  }

  async pageMatching(page: ErrorLogPageCriteria): Promise<ErrorLogRecord[]> {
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

  async countMatching(criteria: ErrorLogCriteria): Promise<number> {
    return this.matching(criteria).length
  }

  async stats(criteria: ErrorLogCriteria, since: Date): Promise<ErrorLogStats> {
    const rows = this.matching(criteria)
    return {
      total: rows.length,
      today: rows.filter((row) => row.createdAt && row.createdAt >= since)
        .length,
      server: rows.filter((row) => row.statusCode >= 500).length,
      client: rows.filter(
        (row) => row.statusCode >= 400 && row.statusCode < 500,
      ).length,
    }
  }

  private matching(criteria: ErrorLogCriteria): ErrorLogProps[] {
    let pattern: RegExp | null = null
    if (criteria.search)
      pattern = new RegExp(SearchPattern.escape(criteria.search), 'i')

    return [...this.rows.values()].filter((row) => {
      if (row.user === null) return false
      if (
        criteria.statuses.length > 0 &&
        !criteria.statuses.includes(row.statusCode)
      )
        return false
      if (pattern && !pattern.test(row.message)) return false
      if (!DatePeriodMatch.contains(criteria.period, row.createdAt))
        return false
      if (criteria.resolved === true && !row.resolved) return false
      if (criteria.resolved === false && row.resolved) return false
      return true
    })
  }

  private valueAt(row: ErrorLogProps, path: string): string | number {
    const VALUES: Record<string, string | number> = {
      createdAt: row.createdAt?.getTime() ?? 0,
      statusCode: row.statusCode,
      method: row.method,
      url: row.url,
    }
    return VALUES[path] ?? ''
  }

  private view(row: ErrorLogProps): ErrorLogRecord {
    const state = structuredClone(row)
    const createdAt = state.createdAt ?? new Date(0)
    return {
      _id: state.id,
      statusCode: state.statusCode,
      message: state.message,
      cause: state.cause,
      method: state.method,
      url: state.url,
      user: null,
      errors: state.errors,
      resolved: state.resolved,
      resolvedAt: state.resolvedAt,
      createdAt,
      updatedAt: state.updatedAt ?? createdAt,
    }
  }
}
