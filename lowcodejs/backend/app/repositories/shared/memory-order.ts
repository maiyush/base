/**
 * The `sort` of a Mongo listing, for the memory repositories: each path in
 * the order given, text in binary order, as Mongo sorts it without a
 * collation. `valueAt` reads the path from the row.
 */
export class MemoryOrder {
  static compare<T>(
    a: T,
    b: T,
    sort: Readonly<Record<string, 'asc' | 'desc'>>,
    valueAt: (row: T, path: string) => string | number,
  ): number {
    for (const [path, direction] of Object.entries(sort)) {
      const left = valueAt(a, path)
      const right = valueAt(b, path)
      if (left === right) continue
      let result = 1
      if (left < right) result = -1
      if (direction === 'desc') return -result
      return result
    }
    return 0
  }
}
