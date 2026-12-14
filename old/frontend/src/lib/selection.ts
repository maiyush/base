/** The list without the item, if it was already there; otherwise, with it at the end. */
export function toggleItem<T>(list: ReadonlyArray<T>, item: T): Array<T> {
  if (list.includes(item)) return list.filter((entry) => entry !== item)
  return [...list, item]
}

/** State of the "select all" checkbox when only part of the list is checked. */
export function isIndeterminate(
  allSelected: boolean,
  someSelected: boolean,
): boolean {
  return someSelected && !allSelected
}
