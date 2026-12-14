import type { ErrorLog as ErrorLogRecord } from '@lowcodejs/shared'

import type { ErrorLog } from '#domain/error-log/error-log.entity'
import type { LogSortDirection } from '#repositories/logger/logger.repository'
import { type DatePeriod } from '#repositories/shared/date-period'

/**
 * The filter of the error history and of its totals, as the
 * `ErrorLogFilterService` reads it from the query string. Anonymous entries
 * never match it: the listing and the totals leave out the log without a user.
 */
export type ErrorLogCriteria = {
  readonly statuses: ReadonlyArray<number>
  /** Matches the message, case-insensitive, taken literally. */
  readonly search?: string
  /** Over `createdAt`. */
  readonly period: DatePeriod | null
  /** `true` = resolved; `false` = open (legacy without the field included). */
  readonly resolved?: boolean
}

/** A page of the error history; an empty `sort` lists the newest first. */
export type ErrorLogPageCriteria = {
  readonly criteria: ErrorLogCriteria
  readonly sort: Readonly<Record<string, LogSortDirection>>
  readonly skip: number
  readonly limit: number
}

/**
 * The cards of the error history. 5xx is the server's, 4xx the client's: the
 * hook only writes status >= 400, so `server + client = total`.
 */
export type ErrorLogStats = {
  readonly total: number
  /** The part of `total` created from `since` on. */
  readonly today: number
  readonly server: number
  readonly client: number
}

/** A failure as it is stored: already redacted by the `LoggerService`. */
export type ErrorLogEntry = {
  readonly statusCode: number
  readonly message: string
  readonly cause: string | null
  readonly method: string
  readonly url: string
  readonly user: string
  readonly errors: unknown
}

/**
 * The error history of the current workspace (`domain.md` §5). The entry is
 * born from the `LoggerService` (the write barrier), so `append` takes the
 * redacted entry; the resolution goes through the `ErrorLog` entity. Listing
 * and detail return the response shape (`ErrorLogRecord`, with the user loaded).
 */
export abstract class ErrorLogRepository {
  abstract append(entry: ErrorLogEntry): Promise<void>

  /** Resolved or open, as stored. */
  abstract findById(id: string): Promise<ErrorLog | null>

  /** Writes the resolution of the entry. */
  abstract save(errorLog: ErrorLog): Promise<void>

  /** The entry as the detail shows it, resolved or open, or `null`. */
  abstract detail(id: string): Promise<ErrorLogRecord | null>

  abstract pageMatching(page: ErrorLogPageCriteria): Promise<ErrorLogRecord[]>

  abstract countMatching(criteria: ErrorLogCriteria): Promise<number>

  abstract stats(
    criteria: ErrorLogCriteria,
    since: Date,
  ): Promise<ErrorLogStats>
}
