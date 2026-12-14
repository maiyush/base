/**
 * The search of a single-select combobox that shows the chosen one outside the
 * input (placeholder or overlaid label).
 *
 * On pick, Base UI fills the input with the label (`item-press`) and notifies
 * through `onInputValueChange`: wired straight to the search state, that label
 * became `?search=` on the server and the list reopened filtered by it alone; to
 * change the value you had to clear the text first (ROW-06h). Only typing
 * (`input-change`) is a search; the rest clears.
 */
export function typedSearch(
  value: string,
  details: { reason: string },
): string {
  if (details.reason === 'input-change') return value
  return ''
}

/**
 * The Base UI `Select` `items` from any list.
 *
 * Without `items`, `<SelectValue>` draws the **raw value** of the chosen option
 * ("Without items, the Select.Value component renders the raw value" --
 * base-ui.com/react/components/select): the trigger showed an `_id` or a slug
 * instead of the name. Whoever has a "none" option (`__empty__`) passes the first
 * entry in `leading`, so it also has a label.
 */
export type SelectItemOption = { value: string; label: string }

export function toSelectItems<T>(
  list: ReadonlyArray<T>,
  value: (item: T) => string,
  label: (item: T) => string,
  leading: Array<SelectItemOption> = [],
): Array<SelectItemOption> {
  return [
    ...leading,
    ...list.map((item) => ({ value: value(item), label: label(item) })),
  ]
}

/**
 * The items of a paginated combobox: the loaded page plus the selected ones
 * it does not bring. Without the extras, Base UI does not find the chosen one among the
 * items and the chip vanishes (or shows the raw id).
 */
export function withSelectedItems<T extends { _id: string }>(
  list: Array<T>,
  selected: Array<T>,
): Array<T> {
  const idsInList = new Set(list.map((item) => item._id))
  const extras = selected.filter((item) => !idsInList.has(item._id))
  if (extras.length === 0) return list
  return [...list, ...extras]
}

// Limit of chips shown before summarizing the rest as "+N", applicable to the
// DROPDOWN, RELATIONSHIP, USER and USER_GROUP fields when multiple. The config comes from
// `field.visibleChipsLimit`: null/absent = no limit, shows all the
// selected ones.
export function splitVisibleChips<T>(
  items: ReadonlyArray<T>,
  limit: number | null | undefined,
): { readonly visible: ReadonlyArray<T>; readonly hiddenCount: number } {
  if (!limit || limit <= 0 || items.length <= limit) {
    return { visible: items, hiddenCount: 0 }
  }
  return { visible: items.slice(0, limit), hiddenCount: items.length - limit }
}
