import type { DatepickerValue } from '#/components/common/datepicker'
import type { FilterField } from '#/components/common/list-shell/list-shell-context'
import { FIELD_TYPE } from '#/lib/entity'
import { resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import { ROW_FILTER } from '@lowcodejs/shared'

/**
 * What a filter control keeps, discriminated by the kind of control: text, a
 * list of ids, or the datepicker range. Before it was `Record<string, any>`,
 * and then a union read with `typeof`; the `kind` is what tells them apart.
 */
export type FilterValue =
  | { readonly kind: 'text'; readonly value: string }
  | { readonly kind: 'list'; readonly value: Array<string> }
  | { readonly kind: 'date'; readonly value: DatepickerValue | null }

export type FilterValues = Record<string, FilterValue | undefined>

/** Read of a text filter: another kind (or none) comes out empty. */
export function filterText(value: FilterValue | undefined): string {
  if (value?.kind === 'text') return value.value
  return ''
}

/** Read of a list filter: another kind (or none) comes out empty. */
export function filterList(value: FilterValue | undefined): Array<string> {
  if (value?.kind === 'list') return value.value
  return []
}

/** Read of a date filter: only the datepicker range passes. */
export function filterDate(
  value: FilterValue | undefined,
): DatepickerValue | null {
  if (value?.kind === 'date') return value.value
  return null
}

/** Free text filters: the value goes raw into the URL. */
export const TEXT_FILTER_TYPES = new Set<string>([
  FIELD_TYPE.TEXT_SHORT,
  FIELD_TYPE.TEXT_LONG,
])

/** Date range filters: `{slug}-initial` and `{slug}-final` in the URL. */
export const DATE_FILTER_TYPES = new Set<string>([
  FIELD_TYPE.DATE,
  FIELD_TYPE.CREATED_AT,
  FIELD_TYPE.UPDATED_AT,
])

/** List of ids filters (user, group, relationship), CSV in the URL. */
export const ID_LIST_FILTER_TYPES = new Set<string>([
  FIELD_TYPE.USER,
  FIELD_TYPE.USER_GROUP,
  FIELD_TYPE.CREATOR,
  FIELD_TYPE.UPDATER,
  FIELD_TYPE.RELATIONSHIP,
])

/** Every filter kept as a list: the id ones plus dropdown and category. */
export const LIST_FILTER_TYPES = new Set<string>([
  FIELD_TYPE.DROPDOWN,
  FIELD_TYPE.CATEGORY,
  ...ID_LIST_FILTER_TYPES,
])

/** The "Vazio" key of a date filter: `{slug}-empty` in the URL. */
export function dateEmptyKey(slug: string): string {
  return `${slug}${ROW_FILTER.DATE_EMPTY_SUFFIX}`
}

/**
 * Is the date "Vazio" on? The router reads a typed `?x-empty=1` as a number,
 * and the one the screen wrote as text.
 */
export function isDateEmpty(value: unknown): boolean {
  return String(value) === ROW_FILTER.DATE_EMPTY
}

/** The list without the "Vazio" marker: the domain controls do not know it. */
export function withoutEmpty(value: Array<string>): Array<string> {
  return value.filter((item) => item !== ROW_FILTER.EMPTY)
}

export function filterPlaceholder(field: FilterField): string {
  return m.kit_filter_placeholder({
    field: resolveFieldLabel(field, 'filter').toLowerCase(),
  })
}

/** The list filters contract: checked ids and whoever changes them. */
export type FilterListProps = {
  readonly field: FilterField
  readonly value: Array<string>
  readonly onChange: (value: Array<string>) => void
}
