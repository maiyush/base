import type { CSSProperties } from 'react'

import { hexToRgb } from '#/lib/chip-color'
import type { Rgb } from '#/lib/chip-color'
import { FIELD_TYPE } from '#/lib/entity'
import { progressPercent } from '#/lib/progress'
import type { SearchableOption } from '#/lib/row-form-value'
import { formOptionIds, formString } from '#/lib/row-form-value'
import type { FieldOfType, RowReadValue } from '#/lib/row-read'
import {
  isFieldOfType,
  isStorageDocument,
  readEach,
  readFirst,
  readId,
  readIds,
  readLabel,
  readList,
  readMembers,
  readNumber,
  readRows,
  readStorages,
  readText,
  toGroupItems,
} from '#/lib/row-read'
import type { FieldValue, FieldValueItem, RowValues } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import { getLocale } from '#/paraglide/runtime.js'
import type {
  AdministratorUserShowResponse,
  Category,
  Merge,
  RowFieldGroupItem,
  RowPayload,
  RowPayloadValue,
  WorkspaceFieldDropdownResponse,
  WorkspaceFieldShowResponse,
  WorkspaceFileShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

export const ORDER_FIELD_SLUG = 'ordem-kanban'

// The `type` of each draggable thing on the board: a card only drops on a card or on the body
// of a column, a column only drops on a column (_doc-lib/dnd-kit.md#react/guides/multiple-sortable-lists).
export const KANBAN_CARD = 'kanban-card'
export const KANBAN_COLUMN = 'kanban-column'

// Field types whose client-side card sorting (compareRowsByField) produces
// a meaningful order. Text/number (via format) and date compare directly by
// value; dropdown compares by the option label. The other types (relationship,
// user, category, file, group) store objects in the row and do not sort in a
// useful way; they stay out of the "Ordenar por" select.
export const SORTABLE_FIELD_TYPES = new Set<WorkspaceFieldShowResponse['type']>(
  [
    FIELD_TYPE.TEXT_SHORT,
    FIELD_TYPE.TEXT_LONG,
    FIELD_TYPE.DATE,
    FIELD_TYPE.DROPDOWN,
  ],
)

export const TEMPLATE_FIELD_SLUGS = new Set([
  'titulo',
  'descricao',
  'membros',
  'membros-notificados',
  'data-de-inicio',
  'data-de-vencimento',
  'porcentagem-concluida',
  'concluido-notificado',
  'status-anterior',
  'lista',
  'etiquetas',
  'tarefas',
  'comentarios',
])

// With `type`, the field comes back with the `type` known to the compiler; that is what
// lets `readField` return the already narrowed value.
export function getFieldBySlug(
  fields: Array<WorkspaceFieldShowResponse>,
  slug: string,
): WorkspaceFieldShowResponse | undefined
export function getFieldBySlug<T extends WorkspaceFieldShowResponse['type']>(
  fields: Array<WorkspaceFieldShowResponse>,
  slug: string,
  type: T,
): FieldOfType<T> | undefined
export function getFieldBySlug(
  fields: Array<WorkspaceFieldShowResponse>,
  slug: string,
  type?: WorkspaceFieldShowResponse['type'],
): WorkspaceFieldShowResponse | undefined {
  for (const field of fields) {
    if (field.trashed || field.slug !== slug) continue
    if (type === undefined) return field
    if (isFieldOfType(field, type)) return field
  }
  return undefined
}

export function getFirstFieldByType(
  fields: Array<WorkspaceFieldShowResponse>,
  type: WorkspaceFieldShowResponse['type'],
): WorkspaceFieldShowResponse | undefined {
  return fields.find((f) => !f.trashed && f.type === type)
}

/**
 * Resolves the semantic fields of the Kanban template from the table
 * headers. Single source: the board uses the map to render and
 * `resolveKanbanListFieldSlugs` derives from it the slugs requested in the listing.
 */
export function resolveKanbanFieldMap(
  fields: Array<WorkspaceFieldShowResponse>,
): FieldMap {
  const listField =
    getFieldBySlug(fields, 'lista', FIELD_TYPE.DROPDOWN) ||
    getFirstFieldByType(fields, FIELD_TYPE.DROPDOWN)

  return {
    title:
      getFieldBySlug(fields, 'titulo', FIELD_TYPE.TEXT_SHORT) ||
      getFirstFieldByType(fields, FIELD_TYPE.TEXT_SHORT),
    description: getFieldBySlug(fields, 'descricao', FIELD_TYPE.TEXT_LONG),
    members: getFieldBySlug(fields, 'membros', FIELD_TYPE.USER),
    startDate: getFieldBySlug(fields, 'data-de-inicio', FIELD_TYPE.DATE),
    dueDate: getFieldBySlug(fields, 'data-de-vencimento', FIELD_TYPE.DATE),
    progress: getFieldBySlug(
      fields,
      'porcentagem-concluida',
      FIELD_TYPE.TEXT_SHORT,
    ),
    list: listField,
    // No labels until the dedicated "label" field type exists.
    labels: undefined,
    attachments:
      getFieldBySlug(fields, 'anexos', FIELD_TYPE.FIELD_GROUP) ||
      getFieldBySlug(fields, 'anexo', FIELD_TYPE.FILE),
    tasks: getFieldBySlug(fields, 'tarefas', FIELD_TYPE.FIELD_GROUP),
    comments: getFieldBySlug(fields, 'comentarios', FIELD_TYPE.FIELD_GROUP),
  }
}

/**
 * Slugs the board needs to DRAW the cards and group/sort the
 * columns. Feeds the listing `?fields=`: everything that only shows when OPENING a
 * card stays out, because the dialog fetches the full row by id.
 *
 * `descricao`, `tarefas` and `comentarios` are left out on purpose: the card only
 * shows title, dates, members, progress and attachments.
 */
export function resolveKanbanListFieldSlugs(
  fields: Array<WorkspaceFieldShowResponse>,
): Array<string> {
  const active = fields.filter((field) => !field.trashed)
  const map = resolveKanbanFieldMap(active)

  const slugs = new Set<string>()
  const add = (field?: WorkspaceFieldShowResponse): void => {
    if (field) slugs.add(field.slug)
  }

  add(map.title)
  add(map.members)
  add(map.startDate)
  add(map.dueDate)
  add(map.progress)
  add(map.list)
  add(map.attachments)
  // Internal manual order field: without it the columns lose the drag order.
  slugs.add(ORDER_FIELD_SLUG)

  // Columns with "Ordenar por" configured compare by the value of the chosen
  // field; it must come in the listing even without showing on the card.
  for (const option of map.list?.dropdown ?? []) {
    if (option.sortField) slugs.add(option.sortField)
  }

  return Array.from(slugs)
}

function toUserOption(user: RowReadValue): SearchableOption {
  const value = readId(user)
  let label = readLabel(user)
  if (!label) label = value
  return { value, label }
}

export function getAttachmentStorages(
  row: WorkspaceRowShowResponse,
  field?: WorkspaceFieldShowResponse,
): Array<WorkspaceFileShowResponse> {
  if (!field) return []
  const raw = row[field.slug]

  if (field.type === FIELD_TYPE.FILE) {
    return readList(raw).filter(isStorageDocument)
  }

  if (field.type === FIELD_TYPE.FIELD_GROUP) {
    const fileFieldSlug = (field.group?.fields ?? []).find(
      (groupField: WorkspaceFieldShowResponse) =>
        groupField.type === FIELD_TYPE.FILE,
    )?.slug
    if (!fileFieldSlug) return []

    return readRows(raw).flatMap((groupRow) =>
      readStorages(groupRow[fileFieldSlug]),
    )
  }

  return []
}

export function getMembersFromRow(
  row: WorkspaceRowShowResponse,
  field?: WorkspaceFieldShowResponse,
): Array<AdministratorUserShowResponse | string> {
  if (!field) return []
  return readMembers(row[field.slug])
}

export function getProgressValue(
  row: WorkspaceRowShowResponse,
  field?: WorkspaceFieldShowResponse,
): number | null {
  if (!field) return null
  const parsed = readNumber(row[field.slug])
  if (parsed === null) return null
  return Math.max(0, Math.min(100, parsed))
}

/** The card task is marked as done (`realizado` = `sim`). */
export function isTaskDone(task: { realizado?: RowReadValue }): boolean {
  return readIds(task.realizado).includes('sim')
}

export function getTaskCompletionPercent(
  tasks: Array<RowFieldGroupItem>,
): number {
  const completed = tasks.filter(isTaskDone).length
  return progressPercent(completed, tasks.length)
}

export function getTitleValue(
  row: WorkspaceRowShowResponse,
  field?: WorkspaceFieldShowResponse,
): string {
  if (!field) return m.common_untitled()
  const text = readLabel(row[field.slug]).trim()
  if (!text) return m.common_untitled()
  return text
}

/**
 * Builds the update payload of the Kanban "list" field (dropdown).
 * GET serializes `category` as null on fields without a category, but the backend
 * validator expects an array, so it normalizes to [] (same pattern as the
 * `buildFieldPayload` used in field management).
 *
 * It returns a field, not row values: it was typed `RowValues` only because the
 * `Record<string, unknown>` of the time accepted any object.
 */
export function buildListFieldPayload(
  listField: WorkspaceFieldShowResponse,
  dropdown: Array<WorkspaceFieldDropdownResponse>,
): Merge<
  WorkspaceFieldShowResponse,
  { dropdown: Array<WorkspaceFieldDropdownResponse>; category: Array<Category> }
> {
  return {
    ...listField,
    dropdown,
    category: listField.category ?? [],
  }
}

/**
 * A quick-form combobox option. The quickForm is seeded by
 * `buildDefaultValuesFromRow`, so the item may arrive as the loose id, as the
 * option the combobox stores (`{ value, label }`) or as the raw object that came
 * from the row (`{ _id }` / `{ id }`), and the list may mix the three shapes.
 */
type QuickFieldOption = FieldValueItem

/**
 * Payload of a field of the card quick form (members, dates, list).
 *
 * `buildRowPayload` from `lib/table` cannot be reused: its `mountRowValue`
 * passes the value through `Array.from`, and `buildDefaultValuesFromRow` stores a
 * single dropdown as a raw string; `'abc'` would become `['a','b','c']`. The two
 * forms have genuinely different value shapes.
 */
// `undefined` is the field the quick form does not have yet: it falls into each
// type's empty value, as it already did.
export function buildQuickFieldPayload(
  field: WorkspaceFieldShowResponse,
  value: FieldValue | Array<QuickFieldOption> | undefined,
): RowPayloadValue {
  if (field.type === FIELD_TYPE.USER) {
    return formOptionIds(value, '_id')
  }

  const text = formString(value)
  if (field.type === FIELD_TYPE.DROPDOWN) {
    if (text) return [text]
    return formOptionIds(value, 'id')
  }

  return text || null
}

/**
 * Extracts a field's scalar value for client-side sorting. Dropdown stores
 * the option id in the row, so it resolves the matching label (falling back to the id
 * on legacy data); the other types use the normalized value directly.
 */
function rowSortValue(
  row: WorkspaceRowShowResponse,
  field: WorkspaceFieldShowResponse,
): string | null {
  const raw = readIds(row[field.slug])[0] ?? null
  if (raw === null) return null
  if (field.type === FIELD_TYPE.DROPDOWN) {
    const option = field.dropdown?.find((opt) => opt.id === raw)
    return option?.label ?? raw
  }
  return raw
}

/**
 * Compares two records by a field, for ASC/DESC sorting of cards
 * inside a Kanban list. Empty values always go to the end.
 * Uses localeCompare with `numeric` to handle numbers and ISO dates.
 */
export function compareRowsByField(
  a: WorkspaceRowShowResponse,
  b: WorkspaceRowShowResponse,
  field: WorkspaceFieldShowResponse,
  direction: 'asc' | 'desc',
): number {
  const aValue = rowSortValue(a, field)
  const bValue = rowSortValue(b, field)
  if (aValue === null && bValue === null) return 0
  if (aValue === null) return 1
  if (bValue === null) return -1
  const comparison = aValue.localeCompare(bValue, getLocale(), {
    numeric: true,
    sensitivity: 'base',
  })
  if (direction === 'desc') return -comparison
  return comparison
}

/** The RGB of a column color, or nothing when it is not defined. */
function columnRgb(color?: string | null): Rgb | undefined {
  if (!color) return undefined
  return hexToRgb(color) ?? undefined
}

/** The column color with transparency. */
function tint(rgb: Rgb, alpha: number): string {
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`
}

/**
 * Background and border tinted by the list color, plus the top stripe in the full color.
 * The neutral background with only the stripe (938ae475f) left the whole board white, and users
 * tell the lists apart by color.
 */
export function columnStyleFromColor(
  color?: string | null,
): CSSProperties | undefined {
  const rgb = columnRgb(color)
  if (!rgb) return undefined
  return {
    backgroundColor: tint(rgb, 0.08),
    borderColor: tint(rgb, 0.22),
    borderTopColor: `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`,
    borderTopWidth: 3,
  }
}

export function columnHeaderStyleFromColor(
  color?: string | null,
): CSSProperties | undefined {
  const rgb = columnRgb(color)
  if (!rgb) return undefined
  return { backgroundColor: tint(rgb, 0.12) }
}

export function buildPayloadFromRow(
  row: WorkspaceRowShowResponse,
  fields: Array<WorkspaceFieldShowResponse>,
): RowPayload {
  const payload: RowPayload = {}

  for (const field of fields) {
    if (field.trashed || field.native) continue
    const value = row[field.slug]

    switch (field.type) {
      case FIELD_TYPE.DROPDOWN:
      case FIELD_TYPE.CATEGORY:
      case FIELD_TYPE.USER:
      case FIELD_TYPE.USER_GROUP:
      case FIELD_TYPE.RELATIONSHIP:
      case FIELD_TYPE.FILE:
        payload[field.slug] = readIds(value)
        break
      case FIELD_TYPE.FIELD_GROUP:
        // The copy gets new items: with the original `_id`, Postgres
        // rejected the group item as a duplicate (409 ROW_UNIQUE_VIOLATION).
        payload[field.slug] = toGroupItems(value).map(withoutId)
        break
      default:
        payload[field.slug] = readText(value)
    }
  }

  return payload
}

function withoutId(item: RowFieldGroupItem): RowFieldGroupItem {
  const { _id: _ignored, ...rest } = item
  return rest
}

export function buildDefaultValuesFromRow(
  row: WorkspaceRowShowResponse,
  fields: Array<WorkspaceFieldShowResponse>,
): RowValues {
  const defaults: RowValues = {}

  for (const field of fields) {
    const value = row[field.slug]

    switch (field.type) {
      case FIELD_TYPE.USER: {
        defaults[field.slug] = readEach(value).map(toUserOption)
        break
      }
      case FIELD_TYPE.USER_GROUP:
        defaults[field.slug] = readIds(value)
        break
      case FIELD_TYPE.DROPDOWN: {
        if (field.multiple) {
          defaults[field.slug] = readIds(value)
        } else {
          // The single dropdown: the form stores the raw id, or nothing.
          defaults[field.slug] = readText(readFirst(value)) || null
        }
        break
      }
      // DATE falls here: the form stores the date as text.
      // Mirrors the `default` of `buildUpdateRowDefaultValues` in `lib/table`:
      // a field without its own handling only accepts text in the form.
      default: {
        defaults[field.slug] = readText(value) ?? ''
      }
    }
  }

  return defaults
}

/**
 * Kanban column order after the options catalog changes: keeps the
 * order the user dragged, removes whoever left and appends whoever came in.
 *
 * Returns **the same array** when nothing changes. The `setState` that uses it runs in an
 * effect, and a new array on every call (even an equal one) triggered another
 * render, which triggered the effect again.
 */
export function mergeColumnOrder(
  previous: Array<string>,
  options: Array<Pick<WorkspaceFieldDropdownResponse, 'id'>>,
): Array<string> {
  const ids = options.map((option) => option.id)
  if (previous.length === 0) {
    if (ids.length === 0) return previous
    return ids
  }

  const next = previous.filter((id) => ids.includes(id))
  for (const id of ids) {
    if (!next.includes(id)) next.push(id)
  }

  const unchanged =
    next.length === previous.length &&
    next.every((id, index) => id === previous[index])
  if (unchanged) return previous
  return next
}

export type FieldMap = {
  title?: WorkspaceFieldShowResponse
  description?: WorkspaceFieldShowResponse
  members?: WorkspaceFieldShowResponse
  startDate?: WorkspaceFieldShowResponse
  dueDate?: WorkspaceFieldShowResponse
  progress?: WorkspaceFieldShowResponse
  list?: WorkspaceFieldShowResponse
  labels?: WorkspaceFieldShowResponse
  attachments?:
    | FieldOfType<typeof FIELD_TYPE.FIELD_GROUP>
    | FieldOfType<typeof FIELD_TYPE.FILE>
  tasks?: FieldOfType<typeof FIELD_TYPE.FIELD_GROUP>
  comments?: FieldOfType<typeof FIELD_TYPE.FIELD_GROUP>
}

/** The card field that opens the dialog already in edit mode. */
export type KanbanEditTarget = 'members' | 'start' | 'due' | 'list'
