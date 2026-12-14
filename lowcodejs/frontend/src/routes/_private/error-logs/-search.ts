import {
  choice,
  dateRangeFilter,
  pickSortDirections,
  withExtra,
} from '#/lib/list-search'
import type {
  AdministratorErrorLogPaginateQuery,
  AdministratorErrorLogStatsQuery,
} from '@lowcodejs/shared'

/**
 * The error log list filters in the URL, checked by hand: the router's `validateSearch`
 * is synchronous and these parsers predate the Zod move, so they stay by hand (`docs/TASKS.md`). Every key is
 * optional on the way out, so a navigation that filters nothing needs no
 * `search`. The page floor belongs to the consumer.
 */
export const validateErrorLogsSearch = withExtra(
  ['statuses', 'date-range-initial', 'date-range-final'] as const,
  (params) => ({ resolved: choice(params.resolved, ['true'] as const) }),
)

export type ErrorLogsSearch = ReturnType<typeof validateErrorLogsSearch>

/**
 * The screen filters without page or order: the list and the stat cards read
 * the same ones, so the numbers match the table.
 */
export function errorLogFilterParams(
  search: ErrorLogsSearch,
): Omit<AdministratorErrorLogStatsQuery, 'timeZone'> {
  // Explicit in both views: without `resolved` the API lists everything.
  const resolved = search.resolved === 'true'
  return {
    ...(search.search && { search: search.search }),
    ...(search.statuses && { statuses: search.statuses }),
    resolved,
    ...dateRangeFilter(
      search['date-range-initial'],
      search['date-range-final'],
    ),
  }
}

/**
 * The list request: the loader and the screen build it from this one place,
 * so both hit the same cache key.
 */
export function errorLogListParams(
  search: ErrorLogsSearch,
): AdministratorErrorLogPaginateQuery {
  return {
    page: search.page,
    perPage: search.perPage,
    ...errorLogFilterParams(search),
    ...pickSortDirections(search, [
      'order-created-at',
      'order-status',
      'order-method',
      'order-url',
    ]),
  }
}
