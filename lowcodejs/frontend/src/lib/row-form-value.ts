import type { DeepPartial } from 'react-hook-form'

import type {
  RowFieldGroupItem,
  RowFieldGroupItemValue,
  RowPayloadValue,
  WorkspaceFieldShowResponse,
  WorkspaceFileShowResponse,
} from '@lowcodejs/shared'

import { FIELD_TYPE } from './entity'
import { isUnknownList } from './payload-guard'
import type {
  FieldValue,
  FieldValueItem,
  FileFieldValue,
  RowWatchedValues,
} from './table'
import { textOf } from './text-of'

/**
 * The record form boundary (`typescript.md` §2.1). The form values come from
 * React Hook Form keyed by the field slug, which only exists at runtime, so
 * `values[slug]` is the whole `FieldValue` union (and `DeepPartial` of it while
 * the form is in progress). This module is the one place where that value is
 * narrowed to what the field type holds: the payload builders in `table.ts`
 * call the reader of the type they are writing, and never check a type
 * themselves. The `defaultValue` of a field (`string | string[] | null`, as the
 * API stores it) is read here too.
 */

/** An option of a searchable picker: the stored value and its label. */
export type SearchableOption = {
  value: string
  label: string
}

/** The value of a FILE field in the form, before becoming a list of ids. */
export function isFileFieldValue(
  value: FieldValue | FieldValueItem | RowFieldGroupItemValue | undefined,
): value is FileFieldValue {
  if (typeof value !== 'object' || value === null) return false
  if (Array.isArray(value)) return false
  if (!('storages' in value)) return false
  return Array.isArray(value.storages)
}

/** The files of a FILE form value; anything else has none. */
export function formStorages(
  value: FieldValue | undefined,
): Array<WorkspaceFileShowResponse> {
  if (isFileFieldValue(value)) return value.storages
  return []
}

/**
 * The items of a FORM field value. Same idea as `readItems` (`row-read.ts`), on the
 * write side: returns the loose item and the caller narrows.
 */
export function formItems(
  value: FieldValue | undefined,
): Array<FieldValueItem> {
  if (!Array.isArray(value)) return []
  return [...value]
}

/** Narrows a form item to the combobox option. */
export function isSearchableOption(
  item: FieldValueItem,
): item is SearchableOption {
  return typeof item === 'object' && item !== null && 'value' in item
}

/** Narrows a form item to text. */
export function isTextItem(item: FieldValueItem): item is string {
  return typeof item === 'string'
}

/** The text items of a list form value (DROPDOWN, CATEGORY, USER_GROUP). */
export function formTextItems(value: FieldValue | undefined): Array<string> {
  return formItems(value).filter(isTextItem)
}

/** The combobox options of a list form value (USER, RELATIONSHIP). */
export function formOptions(
  value: FieldValue | undefined,
): Array<SearchableOption> {
  return formItems(value).filter(isSearchableOption)
}

/** The text of a form value, `''` included; whatever is not text is `null`. */
export function formString(
  value:
    FieldValue | DeepPartial<FieldValue> | Array<FieldValueItem> | undefined,
): string | null {
  if (typeof value === 'string') return value
  return null
}

/** The value of a form list field, or `null` when the form holds a single value. */
export function formList(
  value: FieldValue | undefined,
): Array<FieldValueItem> | null {
  if (Array.isArray(value)) return [...value]
  return null
}

/**
 * The text a text field sends: the form text as is, and the loose value (a list,
 * the FILE object) through `textOf`, as the payload builder always did.
 */
export function formLooseText(value: FieldValue | undefined): string | null {
  if (value === null) return null
  if (typeof value === 'string') return value
  return textOf(value)
}

/**
 * Text of a form value: whatever is not text comes out as `null`. The
 * payload of a text field is `string | null`, not "whatever the form had".
 */
export function toPayloadText(
  value: FieldValue | FieldValueItem | RowFieldGroupItemValue | undefined,
): string | null {
  if (typeof value === 'string') return value || null
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value)
  }
  return null
}

/** List of ids: discards whatever is not text. */
export function toPayloadIds(values: Array<FieldValueItem>): Array<string> {
  const ids: Array<string> = []
  for (const value of values) {
    if (typeof value === 'string') ids.push(value)
    else if (typeof value === 'number') ids.push(String(value))
  }
  return ids
}

/**
 * The ids a list field sends, from the list or from the single value the quick
 * forms store for a single choice.
 */
export function formIds(value: FieldValue | undefined): Array<string> {
  const list = formList(value)
  if (list) return toPayloadIds(list)
  if (value) return toPayloadIds([toPayloadText(value) ?? ''])
  return []
}

/**
 * The id of a combobox option: the option `value` (`{ value, label }`), the
 * `objectKey` of the raw object that came from the row (`_id` of the doc, `id` of the dropdown
 * option), or the item itself when it is already the loose id. `''` when there is none.
 */
export function optionId(
  option: FieldValueItem,
  objectKey: 'id' | '_id' = '_id',
): string {
  if (typeof option === 'string') return option
  if ('value' in option && typeof option.value === 'string') {
    return option.value
  }
  if (objectKey === '_id' && '_id' in option) {
    if (typeof option._id === 'string') return option._id
  }
  if (objectKey === 'id' && 'id' in option) {
    if (typeof option.id === 'string') return option.id
  }
  return ''
}

/**
 * The ids of a quick-form list: each option by `optionId`, the empty ones out.
 * A value that is not a list has none.
 */
export function formOptionIds(
  value: FieldValue | Array<FieldValueItem> | undefined,
  objectKey: 'id' | '_id',
): Array<string> {
  if (!Array.isArray(value)) return []
  return value
    .map((option) => optionId(option, objectKey))
    .filter((id) => id.length > 0)
}

/**
 * A FIELD_GROUP item of the create form ready to send: a FILE subfield
 * (`{ files, storages }`) becomes the list of ids, a list keeps its ids and the
 * rest becomes text.
 */
export function formGroupItems(
  value: FieldValue | undefined,
): Array<RowFieldGroupItem> {
  const items: Array<RowFieldGroupItem> = []
  for (const item of formItems(value)) {
    if (typeof item !== 'object' || item === null) continue

    const normalized: RowFieldGroupItem = {}
    for (const [key, val] of Object.entries(item)) {
      if (isFileFieldValue(val)) {
        normalized[key] = val.storages.map((s) => s._id)
      } else if (Array.isArray(val)) {
        normalized[key] = toPayloadIds(val)
      } else {
        normalized[key] = toPayloadText(val)
      }
    }
    items.push(normalized)
  }
  return items
}

function scalarText(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value)
  }
  return null
}

/**
 * The id of an object of the form: the combobox option (`value`), the dropdown
 * option (`id`) or the raw document (`_id`). Read by `Reflect.get`: the object
 * may have none of the three (a FILE value, for example).
 */
function objectId(value: object): string | null {
  return (
    scalarText(Reflect.get(value, 'value')) ??
    scalarText(Reflect.get(value, 'id')) ??
    scalarText(Reflect.get(value, '_id'))
  )
}

/**
 * The ids a value of the form **in progress** holds (`useWatch`: `DeepPartial`,
 * or `any` with a dynamic `name`): each list item, the object, or the scalar
 * itself, by the combobox `value`, the dropdown `id` or the document `_id`.
 * The conditional rules and the cascade parent read through this.
 */
export function watchedValueIds(value: unknown): Array<string> {
  if (isUnknownList(value)) {
    return value
      .map((item) => {
        if (item && typeof item === 'object') return objectId(item)
        return scalarText(item)
      })
      .filter((item): item is string => Boolean(item))
  }

  if (value && typeof value === 'object') {
    const id = objectId(value)
    if (id) return [id]
    return []
  }

  const scalar = scalarText(value)
  if (scalar) return [scalar]
  return []
}

/**
 * The label of the first combobox option a relationship field holds in the
 * form in progress (`{ value, label }`), trimmed; `''` without one.
 */
export function watchedFirstLabel(value: RowWatchedValues[string]): string {
  if (!Array.isArray(value) || value.length === 0) return ''
  const first: unknown = value[0]
  if (typeof first !== 'object' || first === null) return ''
  if (!('label' in first)) return ''
  const label = first.label
  if (typeof label === 'string') return label.trim()
  return ''
}

/**
 * The FIELD_GROUP items of a field watched in the form in progress (`useWatch`
 * with a dynamic `name` returns `any`): the objects of the list, as the form
 * keeps them.
 */
export function watchedGroupItems(value: unknown): Array<RowFieldGroupItem> {
  if (!Array.isArray(value)) return []
  return value.filter(
    (item): item is RowFieldGroupItem =>
      typeof item === 'object' && item !== null,
  )
}

/**
 * Whether the form value is empty for the required check: `null`, `''`, an
 * empty list or a FILE value without files.
 */
export function isEmptyFormValue(value: FieldValue | undefined): boolean {
  if (value === null || value === undefined || value === '') return true
  if (Array.isArray(value)) return value.length === 0
  if (isFileFieldValue(value)) return value.storages.length === 0
  return false
}

/** Whether a payload value has something (not `null`, empty text or an empty list). */
export function hasPayloadValue(value: RowPayloadValue | undefined): boolean {
  if (value === null || value === undefined) return false
  if (typeof value === 'string' && value.length === 0) return false
  if (Array.isArray(value) && value.length === 0) return false
  return true
}

/** The text `defaultValue` of a field; a list or nothing is `null`. */
export function defaultText(
  field: Pick<WorkspaceFieldShowResponse, 'defaultValue'>,
): string | null {
  if (typeof field.defaultValue === 'string') return field.defaultValue
  return null
}

/** The types whose `defaultValue` is a list (FILE has no text default). */
const MULTI_VALUE_DEFAULT_TYPES: ReadonlyArray<string> = [
  FIELD_TYPE.DROPDOWN,
  FIELD_TYPE.CATEGORY,
  FIELD_TYPE.USER,
  FIELD_TYPE.USER_GROUP,
  FIELD_TYPE.RELATIONSHIP,
]

/**
 * The `defaultValue` in the shape the field type stores: a list for the
 * multiple-choice ones, text for the rest, `null` for empty. Twin of
 * `FieldService`'s `normalizeDefault`, and the list of types is the same on both
 * sides; FILE is left **out** on purpose: a file has no text default.
 *
 * The field editor form holds the default as text or list, by the type being
 * edited; this is where it becomes what the API stores.
 */
export function normalizeDefaultValue(
  type: string,
  defaultValue: string | Array<string>,
): string | Array<string> | null {
  if (MULTI_VALUE_DEFAULT_TYPES.includes(type)) {
    if (Array.isArray(defaultValue)) {
      if (defaultValue.length > 0) return defaultValue
      return null
    }
    if (defaultValue) return [defaultValue]
    return null
  }

  // TEXT_SHORT, TEXT_LONG, DATE become strings
  if (Array.isArray(defaultValue)) {
    const [first] = defaultValue
    if (first !== undefined) return first
    return null
  }
  return defaultValue || null
}

/** The list `defaultValue` of a field: the list itself, a text as one item. */
export function defaultIds(
  field: Pick<WorkspaceFieldShowResponse, 'defaultValue'>,
): Array<string> {
  const value = field.defaultValue
  if (Array.isArray(value)) return value
  if (typeof value === 'string' && value) return [value]
  return []
}
