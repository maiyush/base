import type { Logger, JsonObject } from '@lowcodejs/shared'

import { type DatePeriod } from '#repositories/shared/date-period'

export type LogSortDirection = 'asc' | 'desc'

/**
 * Which actions the history shows: only the ones asked for, or every one but
 * those the `Setting` turned off.
 */
export type LoggerActionScope =
  | { readonly kind: 'only'; readonly actions: ReadonlyArray<string> }
  | { readonly kind: 'except'; readonly actions: ReadonlyArray<string> }

/**
 * The filter of the history listing and of its totals, as the
 * `LoggerAuditFilterService` reads it from the query string: both routes count
 * exactly what the table lists.
 */
export type LoggerAuditCriteria = {
  readonly actions: LoggerActionScope | null
  readonly objects: ReadonlyArray<string>
  /** Who did it, by user id. */
  readonly users: ReadonlyArray<string>
  /** Over `createdAt`. */
  readonly period: DatePeriod | null
  /** Matches url, object id, action or object, accent-insensitive. */
  readonly search?: string
  /**
   * The logs of one object: its id alone or inside the comma list a bulk
   * operation writes (`a,b,c`). The history of a row.
   */
  readonly objectId?: string
}

/** A page of the history; an empty `sort` lists the newest first. */
export type LoggerAuditPageCriteria = {
  readonly criteria: LoggerAuditCriteria
  readonly sort: Readonly<Record<string, LogSortDirection>>
  readonly skip: number
  readonly limit: number
}

export type LoggerAuditStats = {
  readonly total: number
  /** The part of `total` created from `since` on. */
  readonly today: number
  readonly byAction: Record<string, number>
}

/**
 * An audit entry as it is stored: already redacted, with the path only, by
 * the `LoggerService`. Users go by id; the response loads them back.
 */
export type LoggerEntry = {
  readonly url: string
  readonly user: string | null
  readonly action: Logger['action']
  readonly object: NonNullable<Logger['object']>
  readonly object_id: string | null
  readonly content: JsonObject | null
  // Only the global hook resolves the audit of the referenced ROW; the chat
  // has nothing to fill here.
  readonly creator?: string | null
  readonly updater?: string | null
  readonly objectCreatedAt?: Date | null
  readonly objectUpdatedAt?: Date | null
}

/**
 * The audit history of the current workspace (`domain.md` §5). Append-only:
 * an entry is never changed after it is written, so there is no entity on the
 * writing path, only the entry the `LoggerService` already redacted. Reads
 * return the response shape (`Logger`, with `user`, `creator` and `updater`
 * loaded) straight from the query.
 */
export abstract class LoggerRepository {
  abstract append(entry: LoggerEntry): Promise<void>

  /** The entry as the detail shows it, or `null`. */
  abstract detail(id: string): Promise<Logger | null>

  abstract pageMatching(page: LoggerAuditPageCriteria): Promise<Logger[]>

  abstract countMatching(criteria: LoggerAuditCriteria): Promise<number>

  /** The cards of the history screen, over the same filter as the listing. */
  abstract stats(
    criteria: LoggerAuditCriteria,
    since: Date,
  ): Promise<LoggerAuditStats>
}
