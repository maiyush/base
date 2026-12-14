/**
 * Sort direction of the listings: the single source of the validators, instead
 * of the `['asc', 'desc']` literal repeated in each one.
 */
export const SORT_DIRECTION = {
  ASC: 'asc',
  DESC: 'desc',
} as const

export type SortDirection = (typeof SORT_DIRECTION)[keyof typeof SORT_DIRECTION]

export const SORT_DIRECTIONS: ReadonlyArray<SortDirection> =
  Object.values(SORT_DIRECTION)
