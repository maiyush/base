import { Service } from 'fastify-decorators'

import type { ErrorLogCriteria } from '#repositories/error-log/error-log.repository'
import { DateContract } from '#services/date/date.contract'

/**
 * The filters of the Historico de erros screen, as they arrive from the query string. The
 * listing (`/error-logs/paginated`) and the totals (`/error-logs/stats`) read the
 * same ones, so the cards count exactly what the table lists.
 */
export type ErrorLogFilterInput = {
  readonly search?: string
  // CSV of HTTP statuses (e.g. "404,500").
  readonly statuses?: string
  // Intervalo ISO sobre `createdAt`.
  readonly 'date-from'?: string
  readonly 'date-to'?: string
  // `true` = resolved; `false` = open; absent = all.
  readonly resolved?: boolean
}

@Service()
export default class ErrorLogFilterService {
  constructor(private readonly date: DateContract) {}

  /** CSV from the URL: integers only, so as not to build an `$in` with junk. */
  private parseStatuses(raw: string | undefined): Array<number> {
    if (!raw) return []

    return raw
      .split(',')
      .map((token) => Number(token.trim()))
      .filter((value) => Number.isInteger(value))
  }

  /**
   * The `ErrorLogRepository` criterion. A status that is not an integer and an invalid
   * date are discarded; the anonymous log is left out in the repository.
   */
  build(input: ErrorLogFilterInput): ErrorLogCriteria {
    return {
      statuses: this.parseStatuses(input.statuses),
      search: input.search,
      period: {
        from: this.date.parse(input['date-from']),
        to: this.date.parse(input['date-to']),
      },
      resolved: input.resolved,
    }
  }
}
