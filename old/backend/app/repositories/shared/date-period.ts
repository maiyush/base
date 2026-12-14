import type { QueryValue } from '@lowcodejs/shared'

/** An interval of instants; a missing end leaves that side open. */
export type DatePeriod = {
  readonly from: Date | null
  readonly to: Date | null
}

/**
 * The period as the Mongo repositories filter it and as the memory ones
 * match it: the rule (both ends inclusive, no end = no filter) exists once.
 */
export class DatePeriodMatch {
  /** `{ $gte, $lte }` with the ends present, or `null` when there is none. */
  static range(period: DatePeriod | null): QueryValue | null {
    if (!period) return null
    const range: Record<string, Date> = {}
    if (period.from) range.$gte = period.from
    if (period.to) range.$lte = period.to
    if (Object.keys(range).length === 0) return null
    return range
  }

  static contains(period: DatePeriod | null, at: Date | null): boolean {
    if (!period) return true
    if (period.from && (!at || at < period.from)) return false
    if (period.to && (!at || at > period.to)) return false
    return true
  }
}
