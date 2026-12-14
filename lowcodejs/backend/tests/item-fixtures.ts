/**
 * The `index` item of a list the case itself built (fields created,
 * calls recorded by a double, rows inserted).
 *
 * With `noUncheckedIndexedAccess` the index types as `T | undefined`, as it is at
 * runtime. In a spec the absence is a case failure: here it comes out with the position in
 * the message, and not as a `TypeError` three lines later. A negative index
 * counts from the end, like `Array.prototype.at`.
 */
export function itemAt<T>(list: readonly T[], index: number): T {
  const item = list.at(index)
  if (item === undefined) {
    throw new Error(`Item ${index} ausente numa lista de ${list.length}`)
  }
  return item
}
