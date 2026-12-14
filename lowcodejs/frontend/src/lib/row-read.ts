import type { DeepPartial } from 'react-hook-form'

import type { SearchableOption } from '#/lib/row-form-value'
import type {
  AdministratorUserGroupShowResponse,
  AdministratorUserShowResponse,
  EvaluationSummary,
  JsonObject,
  JsonValue,
  Merge,
  ReactionSummary,
  RowFieldGroupItem,
  RowFieldGroupItemValue,
  RowPayloadValue,
  ValueOf,
  WorkspaceFieldShowResponse,
  WorkspaceFileShowResponse,
  WorkspaceRowFieldItemResponse,
  WorkspaceRowFieldValueMapResponse,
  WorkspaceRowFieldValueResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import type { FieldType } from './entity'
import { FIELD_TYPE, ROW_STATUS } from './entity'
import { isRecord } from './payload-guard'
import type { FieldValue } from './table'
import { textOf } from './text-of'

/**
 * The row boundary (`typescript.md` §2.1). A row arrives from the API with a
 * dynamic index (`row[slug]` is the whole `RowResultValue` union, because the
 * slug only exists at runtime), and this module is the one place where that
 * value is narrowed: by the field type (`readField`) when the caller knows the
 * field, by shape (`readText`, `readIds`, ...) when it reads a sub-row or a
 * legacy value. Outside this file nobody checks the type of a row value.
 */

/**
 * Anything READ from a row: a field value or an item inside it. The two shapes
 * overlap but neither contains the other, so whoever normalizes a read value
 * accepts both.
 */
export type RowReadValue =
  WorkspaceRowFieldValueResponse | WorkspaceRowFieldItemResponse

/**
 * What is read from a row when the shape of the populated object is not known
 * by the client (the row of a related table, a dropdown option). It came from
 * `JSON.parse`, so it is `JsonValue`: closed, yet still narrowed to be read.
 */
export type RowLooseValue = JsonValue

/** A `Field` whose `type` the compiler knows. It is what ties the slug to the type. */
export type FieldOfType<T extends FieldType> = Merge<
  WorkspaceFieldShowResponse,
  { type: T }
>

export function isFieldOfType<T extends FieldType>(
  field: WorkspaceFieldShowResponse,
  type: T,
): field is FieldOfType<T> {
  return field.type === type
}

/**
 * Narrows a value READ from a row to a subdocument: that is how the
 * items of a FIELD_GROUP come back (with `_id`), unlike the write side, where the
 * item is a `RowFieldGroupItem`. Mirror of the backend.
 */
export function isRowDocument(
  value: WorkspaceRowFieldItemResponse,
): value is WorkspaceRowShowResponse {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    '_id' in value
  )
}

/**
 * Narrows an item read from a row to a file. A `Row` also has `_id`,
 * so `isRowDocument` alone does not tell them apart: what distinguishes the file is
 * the `url` + `originalName` pair.
 */
export function isStorageDocument(
  value: RowReadValue,
): value is WorkspaceFileShowResponse {
  return (
    typeof value === 'object' &&
    value !== null &&
    'url' in value &&
    'originalName' in value
  )
}

/** Narrows an item read from a row to text. */
export function isText(value: WorkspaceRowFieldItemResponse): value is string {
  return typeof value === 'string'
}

/**
 * Narrows a field value to ONE item: a loose id or a populated document.
 * What remains of `RowFieldValue` (list, reaction/evaluation summary, UI
 * boolean) is not a field item and falls out.
 */
export function isRowFieldItem(
  value: RowReadValue | undefined,
): value is WorkspaceRowFieldItemResponse {
  if (typeof value === 'string') return true
  if (typeof value !== 'object' || value === null) return false
  if (Array.isArray(value)) return false
  return '_id' in value
}

export function isUserDocument(
  item: RowReadValue,
): item is AdministratorUserShowResponse {
  return (
    typeof item === 'object' &&
    item !== null &&
    '_id' in item &&
    'email' in item
  )
}

function isGroupDocument(
  item: WorkspaceRowFieldItemResponse,
): item is AdministratorUserGroupShowResponse {
  return typeof item === 'object' && '_id' in item && 'permissions' in item
}

function isReactionSummary(
  value: WorkspaceRowFieldValueResponse | undefined,
): value is ReactionSummary {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    '_likeCount' in value
  )
}

function isEvaluationSummary(
  value: WorkspaceRowFieldValueResponse | undefined,
): value is EvaluationSummary {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    '_average' in value
  )
}

function isRowStatus(value: string): value is ValueOf<typeof ROW_STATUS> {
  return Object.values(ROW_STATUS).some((status) => status === value)
}

/** The text of a read value: whatever is not text comes out as `null`. */
export function readText(value: RowReadValue | undefined): string | null {
  if (typeof value === 'string') return value
  return null
}

/**
 * The items of a value READ from a row: an array passes straight through, a scalar becomes a
 * one-item list. Returns `RowFieldItem`, and the caller narrows to what the field
 * type expects; before it was `toArray<T>(value: unknown)`, and the `T` chosen
 * by the caller was an assertion nobody checked.
 */
export function readItems(
  value: RowReadValue | undefined,
): Array<WorkspaceRowFieldItemResponse> {
  if (Array.isArray(value)) return [...value]
  if (value === null || value === undefined) return []
  if (typeof value === 'boolean') return []
  if (typeof value === 'object' && !('_id' in value)) return []
  return [value]
}

/**
 * The combobox option of a read item (user, group, sub-row): the `_id` as
 * value and the `name` as label (the `_id` without one); a loose id is both.
 */
export function readOption(
  item: WorkspaceRowFieldItemResponse,
): SearchableOption {
  if (typeof item !== 'string' && '_id' in item) {
    let label = item._id
    if ('name' in item && typeof item.name === 'string') label = item.name
    return { value: item._id, label }
  }
  return { value: String(item), label: String(item) }
}

/** The id of a read item: the `_id` of a document, the loose id itself. */
export function readItemId(item: WorkspaceRowFieldItemResponse): string {
  if (typeof item !== 'string' && '_id' in item) return item._id
  return String(item)
}

/** The items of a read list; a value that is not a list has none. */
export function readList(value: RowReadValue | undefined): Array<RowReadValue> {
  if (Array.isArray(value)) return [...value]
  return []
}

/**
 * Whether the read value is a list, empty included: a projected listing
 * leaves the key out, the full row brings `[]`, and that is how "not loaded
 * yet" differs from "empty".
 */
export function isListValue(value: RowReadValue | undefined): boolean {
  return Array.isArray(value)
}

/** Each item of a read value: the list, or a single filled value as one item. */
export function readEach(value: RowReadValue | undefined): Array<RowReadValue> {
  if (Array.isArray(value)) return [...value]
  if (value) return [value]
  return []
}

/** The first item of a read value: the head of a list, or the value itself. */
export function readFirst(
  value: RowReadValue | undefined,
): RowReadValue | undefined {
  if (Array.isArray(value)) return value[0]
  return value
}

/**
 * The id of a read item: the `_id` of a populated document, the `value` of a
 * combobox option, the text itself. `extractId`, not `String`: a populated item
 * (user, relationship) is an object, and `String(object)` became
 * "[object Object]" in the comparison.
 */
export function readId(item: RowReadValue | undefined): string {
  if (typeof item === 'object' && item !== null) {
    if ('_id' in item && item._id != null) return String(item._id)
    if ('value' in item && item.value != null) return textOf(item.value)
    return ''
  }
  if (item === null || item === undefined) return ''
  return String(item)
}

/** The ids of a read value, list or single item; empty ids fall out. */
export function readIds(value: RowReadValue | undefined): Array<string> {
  if (Array.isArray(value)) return value.map(readId).filter(Boolean)
  if (value === null || value === undefined) return []
  return [readId(value)].filter(Boolean)
}

/**
 * Text for the screen from a row value: the label of the populated object
 * (name, label, title, email), the list joined by commas, and
 * never "[object Object]".
 */
export function readLabel(value: RowReadValue | undefined): string {
  if (value === null || value === undefined) return ''
  if (Array.isArray(value)) {
    return value.map(readLabel).filter(Boolean).join(', ')
  }
  if (typeof value === 'object') {
    for (const key of ['name', 'label', 'title', 'email']) {
      const candidate: unknown = Reflect.get(value, key)
      if (typeof candidate === 'string' && candidate) return candidate
    }
    return readId(value)
  }
  return String(value)
}

/** The files of a read value: a list of storages, or a single one. */
export function readStorages(
  value: RowReadValue | undefined,
): Array<WorkspaceFileShowResponse> {
  if (Array.isArray(value)) return [...value].filter(isStorageDocument)
  if (value !== undefined && isStorageDocument(value)) return [value]
  return []
}

/**
 * The groups of a USER_GROUP value read from a row: every populated object of
 * the list (the API populates the group lean, so only the object is checked).
 */
export function readGroups(
  value: RowReadValue | undefined,
): Array<AdministratorUserGroupShowResponse> {
  return readList(value).filter(
    (item): item is AdministratorUserGroupShowResponse => isRecord(item),
  )
}

/** The members of a read value: loose ids and populated users, in order. */
export function readMembers(
  value: RowReadValue | undefined,
): Array<AdministratorUserShowResponse | string> {
  const members: Array<AdministratorUserShowResponse | string> = []
  for (const item of readEach(value)) {
    if (typeof item === 'string') members.push(item)
    else if (isUserDocument(item)) members.push(item)
  }
  return members
}

/**
 * FIELD_GROUP items for READING: the raw sub-rows, with the populated relations
 * intact (`autor` with `name`, `anexos` with `url`). The counterpart of
 * `toGroupItems`, which flattens everything to ids and only serves sending; never pass
 * the return of this to a payload without `toGroupItem` first.
 */
export function readRows(
  value: RowReadValue | undefined,
): Array<WorkspaceRowShowResponse> {
  if (!Array.isArray(value)) return []
  return [...value].filter(isRowDocument)
}

/**
 * The sub-rows of a FIELD_GROUP value, without requiring `_id`: every object
 * of the list that is not a populated relation (file, user, group) nor a
 * reaction/evaluation summary. `Row` has an open index, so `'url' in item`
 * alone does not tell a file from a sub-row; the guards below do.
 */
export function readSubRows(
  value: RowReadValue | undefined,
): Array<WorkspaceRowShowResponse> {
  return readList(value).filter(isSubRow)
}

function isSubRow(item: RowReadValue): item is WorkspaceRowShowResponse {
  if (typeof item !== 'object' || item === null || Array.isArray(item)) {
    return false
  }
  if ('_likeCount' in item || '_count' in item) return false
  const isGroup = 'slug' in item && 'permissions' in item
  return !isStorageDocument(item) && !isUserDocument(item) && !isGroup
}

/** A number read from a row (progress, manual order); `null` when it is not one. */
export function readNumber(value: RowReadValue | undefined): number | null {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  if (Number.isNaN(parsed)) return null
  return parsed
}

/** Whether the read value has something: not `null`, empty text or an empty list. */
export function hasRowValue(
  value: RowReadValue | RowPayloadValue | undefined,
): boolean {
  if (value === null || value === undefined) return false
  if (typeof value === 'string') return value.trim() !== ''
  if (Array.isArray(value)) return value.length > 0
  return true
}

/**
 * FIELD_GROUP items for SENDING, wherever the value comes from: the read
 * row, the payload or the form in progress (hence `DeepPartial`, which is
 * how React Hook Form types the `useWatch` return). Whatever does not fit in
 * `RowFieldGroupItem` (nested object, number, boolean) is discarded, not
 * coerced, and every populated ref is flattened to an id.
 *
 * It does not serve reading: whoever renders the item (author name, attachment
 * file) uses `readRows`.
 */
export function toGroupItems(
  value:
    WorkspaceRowFieldValueResponse | RowPayloadValue | DeepPartial<FieldValue>,
): Array<RowFieldGroupItem> {
  if (!Array.isArray(value)) return []
  const items: Array<RowFieldGroupItem> = []
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null) continue
    items.push(toGroupItem(entry))
  }
  return items
}

/**
 * A FIELD_GROUP item flattened for SENDING. Use it where the write starts from a
 * read sub-row (`...toGroupItem(row)` instead of `...row`): that is what prevents the
 * populated `autor` and the native `creator`/`updater` from leaking into the payload.
 */
export function toGroupItem(entry: object): RowFieldGroupItem {
  const item: RowFieldGroupItem = {}
  // `Object.entries` over a union of objects returns `any` for the value; the
  // annotation is what prevents that `any` from reaching the `RowFieldGroupItem`.
  for (const [key, entryValue] of Object.entries(entry)) {
    const raw: unknown = entryValue
    if (raw === null || typeof raw === 'string') item[key] = raw
    else if (Array.isArray(raw)) {
      // A ref field INSIDE the item (author, mentions) comes back **populated** from the
      // API (`[{ _id, name, email }]`), and the write item only holds
      // ids. Discarding the object, as before, was not just losing the name on screen:
      // whoever resends the whole array (comment, task, forum message)
      // rewrote the old item with an empty list, erasing the author of whoever had already
      // commented. Keeping the `_id` keeps the link both ways.
      // To READ this same value without losing the name, use `readRows`.
      const entries: Array<unknown> = raw
      const ids: Array<string> = []
      for (const listItem of entries) {
        if (typeof listItem === 'string') {
          ids.push(listItem)
          continue
        }
        if (typeof listItem !== 'object' || listItem === null) continue
        if (!('_id' in listItem)) continue
        const id: unknown = listItem._id
        if (typeof id === 'string') ids.push(id)
      }
      item[key] = ids
    }
  }
  return item
}

/*
 * The loose value (`RowLooseValue`): a row of a related table, whose fields the
 * client only knows at runtime, read as the JSON it is. Walking it takes the
 * same narrowing as any row value, and it happens here too.
 */

/** The list of a loose value, or `null` when it is not one. */
export function looseList(value: RowLooseValue): Array<RowLooseValue> | null {
  if (Array.isArray(value)) return [...value]
  return null
}

/** The items of a loose value: the list, or the value itself as one item. */
export function looseItems(value: RowLooseValue): Array<RowLooseValue> {
  return looseList(value) ?? [value]
}

/** The head of a loose list, or the value itself. */
export function looseFirst(value: RowLooseValue): RowLooseValue {
  if (Array.isArray(value)) return value[0]
  return value
}

/** The object of a loose value (not a list), or `null`. */
export function looseRecord(value: RowLooseValue): JsonObject | null {
  if (isRecord(value)) return value
  return null
}

/** The scalar of a loose value; an object, a list or nothing is `null`. */
export function looseScalar(
  value: RowLooseValue,
): string | number | boolean | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'object') return null
  return value
}

/**
 * A FIELD_GROUP subfield value in the shape its type sends: text for the text
 * types, the list (cut to one item when single) for the choice and ref types.
 * The value comes from `toGroupItem`, so it is already text, list or `null`.
 */
export function toGroupFieldValue(
  field: Pick<WorkspaceFieldShowResponse, 'type' | 'multiple'>,
  value: RowFieldGroupItemValue | undefined,
): RowFieldGroupItemValue {
  switch (field.type) {
    case FIELD_TYPE.TEXT_SHORT:
    case FIELD_TYPE.TEXT_LONG: {
      if (value === null || value === undefined) return ''
      return textOf(value)
    }
    case FIELD_TYPE.DATE: {
      if (!value) return null
      return textOf(value)
    }
    case FIELD_TYPE.DROPDOWN:
    case FIELD_TYPE.CATEGORY: {
      const values = readEach(value).map((item) => textOf(item))
      if (field.multiple) return values
      return values.slice(0, 1)
    }
    case FIELD_TYPE.USER:
    case FIELD_TYPE.USER_GROUP:
    case FIELD_TYPE.FILE:
    case FIELD_TYPE.RELATIONSHIP: {
      const ids = readRefIds(value)
      if (field.multiple) return ids
      return ids.slice(0, 1)
    }
    default:
      if (value === null || value === undefined) return null
      return textOf(value)
  }
}

/**
 * The id of a ref read from a row: the loose id, or the `_id` / `id` / `value`
 * of the populated object (document, dropdown option, combobox option).
 * `null` when there is none.
 */
export function readRefId(
  value: RowReadValue | RowFieldGroupItemValue | undefined,
): string | null {
  if (!value) return null
  if (typeof value === 'string') return value
  if (typeof value === 'object') {
    if ('_id' in value && value._id != null) return String(value._id)
    if ('id' in value && value.id != null) return textOf(value.id)
    if ('value' in value && value.value != null) return textOf(value.value)
  }
  return null
}

/** The ids of a ref read from a row, list or single; the empty ones out. */
export function readRefIds(
  value: RowReadValue | RowFieldGroupItemValue | undefined,
): Array<string> {
  if (Array.isArray(value)) {
    return value
      .map((item) => readRefId(item))
      .filter((id): id is string => id !== null)
  }
  const id = readRefId(value)
  if (id) return [id]
  return []
}

/** A message reaction: the emoji and who reacted with it. */
export type ReactionEntry = {
  emoji: string
  users: Array<string>
}

/**
 * The reactions of a forum message, stored in the row as a list or as the
 * JSON text of one. Anything outside the `{ emoji, users }` shape falls out.
 */
export function readReactions(
  value: RowReadValue | undefined,
): Array<ReactionEntry> {
  if (!value) return []
  if (Array.isArray(value)) return [...value].flatMap(toReactionEntry)
  if (typeof value === 'string') {
    try {
      // `JSON.parse` returns `any`: without the annotation, `return parsed` delivered
      // anything as `ReactionEntry[]`. It goes through the same constructor as the
      // array branch above.
      const parsed: unknown = JSON.parse(value)
      if (!Array.isArray(parsed)) return []
      return parsed.flatMap(toReactionEntry)
    } catch {
      return []
    }
  }
  return []
}

/**
 * The reaction entry of an item read from the row, or nothing. Returns a list for
 * `flatMap` to discard what has no reaction shape, without a type predicate:
 * `ReactionEntry` is not a `RowFieldItem`, so here it is constructed, not
 * narrowed. It takes `unknown` because one of the two callers is the
 * `JSON.parse` of the reaction serialized in the row.
 */
function toReactionEntry(item: unknown): Array<ReactionEntry> {
  if (typeof item !== 'object' || item === null) return []
  if (!('emoji' in item) || typeof item.emoji !== 'string') return []
  if (!('users' in item) || !Array.isArray(item.users)) return []
  return [{ emoji: item.emoji, users: item.users.filter(isText) }]
}

type RowFieldReader<T extends FieldType> = (
  value: WorkspaceRowFieldValueResponse | undefined,
) => WorkspaceRowFieldValueMapResponse[T]

/** A read list: what fails the guard goes out, and what is not a list becomes `[]`. */
function listOf<T extends WorkspaceRowFieldItemResponse>(
  guard: (item: WorkspaceRowFieldItemResponse) => item is T,
): (value: WorkspaceRowFieldValueResponse | undefined) => Array<T> {
  return (value) => {
    if (!Array.isArray(value)) return []
    return [...value].filter(guard)
  }
}

function readUser(
  value: WorkspaceRowFieldValueResponse | undefined,
): AdministratorUserShowResponse | null {
  if (typeof value !== 'object' || value === null) return null
  if (Array.isArray(value)) return null
  if ('_id' in value && 'email' in value) return value
  return null
}

function readStatus(
  value: WorkspaceRowFieldValueResponse | undefined,
): ValueOf<typeof ROW_STATUS> | null {
  if (typeof value === 'string' && isRowStatus(value)) return value
  return null
}

function readIdentifier(
  value: WorkspaceRowFieldValueResponse | undefined,
): string {
  if (typeof value === 'string') return value
  return ''
}

/**
 * One reader per field type, each returning what `WorkspaceRowFieldValueMapResponse`
 * promises for that type. It is the only table that narrows a value read from a row;
 * total by construction: a new type in `FIELD_TYPE` without a reader does not compile.
 */
const ROW_FIELD_READERS: { [T in FieldType]: RowFieldReader<T> } = {
  [FIELD_TYPE.TEXT_SHORT]: readText,
  [FIELD_TYPE.TEXT_LONG]: readText,
  [FIELD_TYPE.HTML_CONTENT]: readText,
  [FIELD_TYPE.DATE]: readText,
  [FIELD_TYPE.DROPDOWN]: listOf(isText),
  [FIELD_TYPE.CATEGORY]: listOf(isText),
  [FIELD_TYPE.FILE]: listOf(isStorageDocument),
  [FIELD_TYPE.USER]: listOf(isUserDocument),
  [FIELD_TYPE.USER_GROUP]: listOf(isGroupDocument),
  [FIELD_TYPE.RELATIONSHIP]: listOf(isRowDocument),
  [FIELD_TYPE.FIELD_GROUP]: listOf(isRowDocument),
  [FIELD_TYPE.REACTION]: (value) => {
    if (isReactionSummary(value)) return value
    return { _likeCount: 0, _unlikeCount: 0, _userReaction: null }
  },
  [FIELD_TYPE.EVALUATION]: (value) => {
    if (isEvaluationSummary(value)) return value
    return { _average: 0, _count: 0, _userValue: null }
  },
  [FIELD_TYPE.CREATOR]: readUser,
  [FIELD_TYPE.UPDATER]: readUser,
  [FIELD_TYPE.IDENTIFIER]: readIdentifier,
  [FIELD_TYPE.CREATED_AT]: readText,
  [FIELD_TYPE.UPDATED_AT]: readText,
  [FIELD_TYPE.TRASHED_AT]: readText,
  [FIELD_TYPE.STATUS]: readStatus,
}

/**
 * Reads the value of a row field already with the type `WorkspaceRowFieldValueMapResponse` promises
 * for `field.type`. The slug is a runtime string, so `row[slug]` alone is the
 * whole `RowResultValue` union; the field `type` is what narrows, and this is
 * where it happens: once, instead of `Array.isArray`/`typeof` in each
 * reader.
 *
 * A raw `Field` has `type` as the whole union and returns the whole union; to
 * narrow, resolve the field by type (`getFieldBySlug(fields, slug, type)`)
 * or go through `isFieldOfType`.
 */
export function readField<T extends FieldType>(
  row: WorkspaceRowShowResponse,
  field: FieldOfType<T>,
): WorkspaceRowFieldValueMapResponse[T] {
  const reader: RowFieldReader<T> = ROW_FIELD_READERS[field.type]
  return reader(row[field.slug])
}
