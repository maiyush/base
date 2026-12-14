/**
 * Copy of the `_id` cache with the new items on top. It is the cache the
 * paginated multi-selects keep for the chip of whoever left the loaded page.
 */
export function mergeById<T extends { _id: string }>(
  cache: ReadonlyMap<string, T>,
  items: Iterable<T>,
): Map<string, T> {
  const next = new Map(cache)
  for (const item of items) next.set(item._id, item)
  return next
}

/** The list with the item of the same `_id` swapped for the new version. */
export function replaceById<T extends { _id: string }>(
  list: ReadonlyArray<T>,
  item: T,
): Array<T> {
  return list.map((entry) => {
    if (entry._id === item._id) return item
    return entry
  })
}

/**
 * The `combine` of the `useQueries` of the `use*ById` hooks: the results that arrived,
 * by `_id`. It stays outside the hooks on purpose: `combine` is only memoized
 * while the reference does not change, and an inline arrow would return a new Map on
 * every render. A failed id is left out.
 */
export function queryResultsById<T extends { _id: string }>(
  results: ReadonlyArray<{ readonly data?: T }>,
): Map<string, T> {
  const byId = new Map<string, T>()
  for (const result of results) {
    if (result.data) byId.set(result.data._id, result.data)
  }
  return byId
}
