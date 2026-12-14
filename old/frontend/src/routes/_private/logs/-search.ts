import {
  dateRangeFilter,
  pickSortDirections,
  withExtra,
} from '#/lib/list-search'
import type {
  AdministratorAuditLogPaginateQuery,
  AdministratorAuditLogStatsQuery,
} from '@lowcodejs/shared'

/**
 * The log list filters in the URL, checked by hand: the router's `validateSearch`
 * is synchronous and these parsers predate the Zod move, so they stay by hand (`docs/TASKS.md`). Every key is
 * optional on the way out, so a navigation that filters nothing needs no
 * `search`. The page floor belongs to the consumer.
 */
export const validateLogsSearch = withExtra([
  'actions',
  'objects',
  'user',
  'date-range-initial',
  'date-range-final',
] as const)

export type LogsSearch = ReturnType<typeof validateLogsSearch>

/** The screen filters, shared by the list and the stat cards. */
export function logFilterParams(
  search: LogsSearch,
): Omit<AdministratorAuditLogStatsQuery, 'timeZone'> {
  return {
    ...(search.search && { search: search.search }),
    ...(search.actions && { actions: search.actions }),
    ...(search.objects && { objects: search.objects }),
    ...(search.user && { user: search.user }),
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
export function logListParams(
  search: LogsSearch,
): AdministratorAuditLogPaginateQuery {
  return {
    page: search.page,
    perPage: search.perPage,
    ...logFilterParams(search),
    ...pickSortDirections(search, [
      'order-created-at',
      'order-user',
      'order-action',
      'order-object',
      'order-object-id',
      'order-url',
    ]),
  }
}
