/**
 * Dynamic table record: payload, value per arity, query filter and document.
 *
 * A record type used by both sides (`architecture.md` §9).
 */

import type { GroupRef, User, UserRef } from './auth.js'
import type { Base, JsonValue, ValueOf } from './common.js'
import type { Merge } from '../merge.js'
import type { Storage } from './storage.js'
import type {
  FieldGroupItem,
  FieldGroupItemValue,
  FieldValue,
  FieldValueMap,
} from '../dynamic/field.js'
import type { FIELD_TYPE } from '../enums/field-type.js'
import type { REACTION_TYPE, ROW_STATUS } from '../enums/row.js'

/**
 * A document as the driver hands it, after `toEntity` (ids as text), or
 * in a subdocument. It is the edge with the database: the value has not gone through `assertIRow` yet,
 * which is what puts the row into the typed vocabulary.
 */
export type SerializedDocument = { [path: string]: RowFieldValue | JsonValue }

// The value of a field INSIDE a FIELD_GROUP and the item of a FIELD_GROUP list:
// the `dynamic/field` vocabulary (`architecture.md` §10), under the name the row
// code already reads.
export type RowFieldGroupItemValue = FieldGroupItemValue

export type RowFieldGroupItem = FieldGroupItem

// Field types that do NOT go into the client payload: either the platform is the one
// that writes (the native ones), or the value has its own endpoint (REACTION/EVALUATION),
// or the field only exists for rendering (HTML_CONTENT). Mirrors the `skip`s of
// `payload-validator.service.ts`.
export type RowPayloadExcludedFieldType =
  | typeof FIELD_TYPE.REACTION
  | typeof FIELD_TYPE.EVALUATION
  | typeof FIELD_TYPE.HTML_CONTENT
  | typeof FIELD_TYPE.CREATOR
  | typeof FIELD_TYPE.UPDATER
  | typeof FIELD_TYPE.IDENTIFIER
  | typeof FIELD_TYPE.CREATED_AT
  | typeof FIELD_TYPE.UPDATED_AT
  | typeof FIELD_TYPE.TRASHED_AT
  | typeof FIELD_TYPE.STATUS

/**
 * Field type -> payload value map: the `FieldValueMap` of `dynamic/field`,
 * derived from `ROW_FIELD_ARITY`. One source for the builder, the validator and
 * the `RowRepository` contract.
 */
export type RowPayloadFieldValueMap = FieldValueMap

/**
 * The value of ONE field in the send PAYLOAD: the `value` of the `FieldValue`
 * union, without the tag. Whoever holds it also holds the field, whose
 * `_schema` type is the tag (the driver converts by it).
 */
export type RowPayloadValue = FieldValue['value']

// Summaries `RowContextBuilderService` computes and injects into the read row. They were
// declared only in the frontend; here the `Row` index did not know them, and that is why
// the builder needed a loose record to write.
export type EvaluationSummary = {
  _average: number
  _count: number
  _userValue: number | null
}

export type ReactionSummary = {
  _likeCount: number
  _unlikeCount: number
  _userReaction: string | null
}

// The value of ONE field in the RESPONSE. FILE comes back populated (Storage), USER comes back
// lean (UserRef), RELATIONSHIP comes back as the populated row, FIELD_GROUP nested.
export type RowResultValue =
  | string
  | null
  | Array<string>
  | Array<Storage>
  | Array<UserRef>
  | Array<GroupRef>
  | Array<Row>
  | ReactionSummary
  | EvaluationSummary

// Send payload: dynamic keys, typed values (replaces
// Record<string, unknown> in controller/validator/repo).
export type RowPayload = Record<string, RowPayloadValue>

// WRITE document: the payload after `RelationshipBuilder.extract`,
// ready for the `RowStore`. Two differences from `RowPayload`:
//  - RELATIONSHIP OWNS_FK became `string | null` (the `[id]` was flattened) and the
//    REVERSE/PIVOT ones left the document (they became `pending` links);
//  - the native fields the server fills come in here, never in the client payload.
// The value of a field in the write document: the payload's, plus `Date` (the
// date native fields the server stamps).
export type RowWriteValue = RowPayloadValue | Date

export type RowWriteDocument = Merge<
  Record<string, RowWriteValue>,
  {
    creator?: string | null
    updater?: string | null
    status?: ValueOf<typeof ROW_STATUS>
    draftAt?: Date | string | null
    trashedAt?: Date | string | null
    sharedRowSlug?: string | null
  }
>

// Signals `TableAccessMiddleware` injects into the payload and the `RowStore`'s `strict`
// drops when persisting (keys outside the shape). They never come from the client: they describe WHO is
// writing, for field visibility and the "only yours" scope.
export type RowRequesterSignals = {
  actorUserId?: string
  /** A contributor guest: only operates on its own records. */
  __ownOnly?: boolean
  __isOwner?: boolean
  __isAdministrator?: boolean
}

/**
 * Who reads the row: the session id (absent for anonymous) and the
 * `TableAccessMiddleware` signals (`request.ownership`) that decide the projection of the
 * response's hidden fields.
 */
export type RowViewerSignals = {
  readonly actorUserId?: string
  readonly isOwner?: boolean
  readonly isAdministrator?: boolean
}

// The payload as it circulates inside the use-case: the row's dynamic body plus
// the middleware signals. `slug`, `_id` and `creator` need no declaration
// -- they are `string | null`, already covered by the index.
export type RowPayloadEnvelope = Merge<RowPayload, RowRequesterSignals>

// The value of a dynamic filter in the query string: the field slug is the key. The
// values come from the route, so they are scalars or lists of scalars -- the
// Zod `allowUnknownProperties` does not know that and returns `unknown`, and it is
// this type that closes the index of the listing payloads.
export type RowRawFilterValue =
  string | number | boolean | Array<string> | null | undefined

/** Raw route filters: field slug -> value as the query string delivered it. */
export type RowRawFilters = { [filterSlug: string]: RowRawFilterValue }

/**
 * The "Vazio" option of a field filter: `EMPTY` in `?<slug>=` (alone or among
 * the ids of a list) asks for the rows without a value. A date already uses
 * `<slug>-initial`/`-final`, so its empty filter is `?<slug>-empty=1`
 * (`DATE_EMPTY_SUFFIX` + `DATE_EMPTY`).
 */
export const ROW_FILTER = {
  EMPTY: '__empty__',
  DATE_EMPTY_SUFFIX: '-empty',
  DATE_EMPTY: '1',
} as const

/**
 * The guard plugin configuration, as the MASTER saved it on the table. Each guard
 * declares its own format (through `settingsValidator`) and reads only what it
 * recognizes; here the type describes what a JSON document can carry.
 */
export type RowGuardSettingValue =
  | string
  | number
  | boolean
  | null
  | Array<RowGuardSettingValue>
  | { [key: string]: RowGuardSettingValue }

export type RowGuardSettings = { [key: string]: RowGuardSettingValue }

// The value of a field read from a row: what `row[slug]` returns.
export type RowFieldValue = RowResultValue | RowNative[keyof RowNative]

// What the field formatter accepts: the whole value of a read field, or an
// item of it (the formatter calls itself recursively over the lists).
export type RowFormattableValue = RowFieldValue | RowFieldItem

// A value per slug in a document `field.read` knows how to read: the read row, or the
// `doc` the sandbox hands to the script (that one resolves the USER fields to the
// whole user).
export type RowReadableValue =
  RowFormattableValue | User | Array<RowFieldItem | RowFieldGroupItem | User>

// What the sandbox heuristic (`field.infer`) produces: it converts text into
// boolean or number, shapes the row payload does not have.
export type RowInferredValue = RowReadableValue | number | boolean | undefined

// A document `field.read` knows how to read by slug: the read row, or the `doc` the
// sandbox hands to the script -- that one may already have a number or a boolean, because the
// script itself wrote it.
export type RowReadableDocument = { [slug: string]: RowInferredValue }

// An item INSIDE a read field value: the element of the `Array<...>`s of
// `RowResultValue` (id, file, user, group or subdocument).
export type RowFieldItem =
  | string
  | Storage
  | UserRef
  | GroupRef
  | EvaluationSummary
  | ReactionSummary
  | Row

// A read source of a field by slug: an already read row or a write
// payload. The guards read field values from both with the same function.
export type RowFieldSource = Row | RowPayload

// The raw Mongo id inside a filter (`_id`, `$in`, `$nin`). Described by the
// minimal shape that tells it apart -- `toHexString` -- so as not to drag the driver
// into the domain vocabulary.
export type RowObjectId = { toHexString(): string }

// The value of a query node: a literal, a list, or a nested operator (`$in`, `$and`,
// `$regex`, `$gte`...). Recursive on purpose: it is the grammar of Mongo's query
// language, not the shape of a document.
export type QueryValue =
  | string
  | number
  | boolean
  | Date
  | RegExp
  | RowObjectId
  | null
  | Array<QueryValue>
  | { [operator: string]: QueryValue }

/**
 * A raw document of the dynamic collection, as the Mongo driver delivers it: besides what
 * the payload carries, it brings `Date` and the not yet serialized ObjectId.
 */
export type RowCollectionDocument = { [path: string]: QueryValue }

/** A Mongo filter: path (`slug`, `group.slug`, `$and`) -> value or operator. */
export type QueryFilter = { [path: string]: QueryValue }

/** A Mongo update document (`$set`, `$pull`, `$inc`). Same grammar. */
export type UpdateOperators = QueryFilter

// Native fields of the row response. creator/updater are a User ref: they arrive
// populated (UserRef) in the response, but the BE also handles the raw id before the
// populate; hence the union with string.
export type RowNative = {
  _id: string
  status?: ValueOf<typeof ROW_STATUS>
  creator?: UserRef | string | null
  updater?: UserRef | string | null
  createdAt: Date
  updatedAt: Date | null
  trashedAt: Date | null
  draftAt?: Date | null
  sharedRowSlug?: string | null
}

// Row response: typed native fields + a dynamic index closed over
// `RowResultValue` (plus what the native fields themselves carry, so they fit
// the index). Before, the index was `unknown` here, "because of the interop with the
// raw database document" -- except the FRONTEND already mirrored this narrowed
// version, and reading `row[slug]` in the backend came out with no type at all.
export type Row = Merge<
  RowNative,
  { [slug: string]: RowResultValue | RowNative[keyof RowNative] }
>

// Field type -> response value map (single source, no conditional type).
export type RowFieldValueMap = {
  [FIELD_TYPE.TEXT_SHORT]: string | null
  [FIELD_TYPE.TEXT_LONG]: string | null
  [FIELD_TYPE.HTML_CONTENT]: string | null
  [FIELD_TYPE.DATE]: Date | string | null
  [FIELD_TYPE.DROPDOWN]: Array<string>
  [FIELD_TYPE.CATEGORY]: Array<string>
  [FIELD_TYPE.FILE]: Array<Storage>
  [FIELD_TYPE.USER]: Array<UserRef>
  [FIELD_TYPE.USER_GROUP]: Array<GroupRef>
  [FIELD_TYPE.RELATIONSHIP]: Array<Row>
  [FIELD_TYPE.FIELD_GROUP]: Array<Row>
  [FIELD_TYPE.REACTION]: Array<string>
  [FIELD_TYPE.EVALUATION]: Array<string>
  [FIELD_TYPE.CREATOR]: UserRef | string
  [FIELD_TYPE.UPDATER]: UserRef | string | null
  [FIELD_TYPE.IDENTIFIER]: string
  [FIELD_TYPE.CREATED_AT]: Date | string | null
  [FIELD_TYPE.UPDATED_AT]: Date | string | null
  [FIELD_TYPE.TRASHED_AT]: Date | string | null
  [FIELD_TYPE.STATUS]: ValueOf<typeof ROW_STATUS>
}

export type Reaction = Merge<
  Base,
  {
    user: User
    type: ValueOf<typeof REACTION_TYPE>
  }
>

/**
 * An item marked as favorite by a user (Documents layout). Only the mark: the
 * virtual "Favoritos" folder and the `?favorites=true` filter of the listing.
 */
export type RowFavorite = Merge<
  Base,
  {
    user: string
    table: string
    row: string
  }
>

/**
 * A previous version of the file of a FILE field of a row (Documents layout).
 * The current file stays on the row; here are the ones it replaced, with who
 * sent the swap.
 */
export type RowFileVersion = Merge<
  Base,
  {
    table: string
    row: string
    field: string
    storage: string
    author: string | null
  }
>

export type Evaluation = Merge<
  Base,
  {
    user: User
    value: number
  }
>

/**
 * Why the row was refused to the actor. A fact, and not an HTTP response: the use-case
 * translates it (`#exceptions/handler`). A denied read answers as a
 * nonexistent row, so as not to leak its existence.
 */
export const ROW_ACCESS_REFUSAL = {
  ROW_NOT_FOUND: 'ROW_NOT_FOUND',
  WRITE_RESTRICTED: 'WRITE_RESTRICTED',
} as const

export type RowNotFound = {
  readonly code: typeof ROW_ACCESS_REFUSAL.ROW_NOT_FOUND
}

/** A guard denied the write; `reason` is its sentence. */
export type RowWriteRestricted = {
  readonly code: typeof ROW_ACCESS_REFUSAL.WRITE_RESTRICTED
  readonly reason: string | undefined
}

/** The shape of a read value (`RowValues.shapeOf`), discriminated by `kind`. */
export type RowValueShape =
  | { readonly kind: 'empty' }
  | { readonly kind: 'date'; readonly value: Date }
  | { readonly kind: 'text'; readonly value: string }
  | { readonly kind: 'scalar'; readonly value: number | boolean }
  | { readonly kind: 'list'; readonly items: RowFormattableValue[] }
  | { readonly kind: 'document'; readonly value: Row }
  | { readonly kind: 'other'; readonly value: RowFormattableValue }

/** The field values of a row: narrowing and conversion. */
export class RowValues {
  /**
   * A filled payload value: present and not blank (whitespace-only
   * text and an empty list count as empty).
   */
  static isFilled(value: RowPayloadValue | undefined): boolean {
    if (value === null || value === undefined) return false
    if (typeof value === 'string') return value.trim().length > 0
    if (Array.isArray(value)) return value.length > 0
    return true
  }

  /** The text of a read value; `null` when the value is not text. */
  static textOrNull(value: unknown): string | null {
    if (typeof value === 'string') return value
    return null
  }

  /** The text with at least one character (spaces count); `null` otherwise. */
  static nonEmptyText(value: unknown): string | null {
    const text = RowValues.textOrNull(value)
    if (!text) return null
    return text
  }

  /** The text with something besides spaces, as stored; `null` otherwise. */
  static filledText(value: unknown): string | null {
    const text = RowValues.textOrNull(value)
    if (!text || !text.trim()) return null
    return text
  }

  /** The number of a read value; `null` when the value is not a number. */
  static numberOrNull(value: unknown): number | null {
    if (typeof value === 'number') return value
    return null
  }

  /** The `Date` of a read value; `null` when the value is not a `Date`. */
  static dateOrNull(value: unknown): Date | null {
    if (value instanceof Date) return value
    return null
  }

  /**
   * Text or number as the scalar the database stored (the slug source, the
   * order field); `null` for any other shape.
   */
  static scalarOrNull(value: unknown): string | number | null {
    if (typeof value === 'string' || typeof value === 'number') return value
    return null
  }

  /**
   * A scalar as text: the text itself, a number or boolean by `String`, a
   * `Date` by `toString`; `null` for a list, an object or nothing.
   */
  static scalarText(value: unknown): string | null {
    if (typeof value === 'string') return value
    if (typeof value === 'number' || typeof value === 'boolean')
      return String(value)
    if (value instanceof Date) return value.toString()
    return null
  }

  /** The items of a list; `null` when the value is not a list. */
  static listOrNull(value: unknown): unknown[] | null {
    if (Array.isArray(value)) {
      const items: unknown[] = value
      return items
    }
    return null
  }

  /**
   * The write document as a payload: the `Date` values (stamped by the
   * server, never in a parsed package) are left out.
   */
  static payloadOf(doc: RowWriteDocument): RowPayload {
    const payload: RowPayload = {}
    for (const [key, value] of Object.entries(doc)) {
      if (value instanceof Date) continue
      payload[key] = value
    }
    return payload
  }

  /** Absent, `null`, `''` or an empty list: the empty payload value. */
  static isEmpty(value: unknown): boolean {
    if (value === undefined || value === null || value === '') return true
    return Array.isArray(value) && value.length === 0
  }

  /** The items of a list; a loose value (even `null`) becomes the only item. */
  static itemsOf(value: unknown): unknown[] {
    if (Array.isArray(value)) return value
    return [value]
  }

  /** Whether the value is a list, keeping the list member of its type. */
  static isList<T>(value: T): value is Extract<T, readonly unknown[]> {
    return Array.isArray(value)
  }

  /** The items of a list; `[]` when the value is not a list. */
  static listOrEmpty(value: unknown): unknown[] {
    if (Array.isArray(value)) return value
    return []
  }

  /** The object items (subdocuments) of a list; the rest is left out. */
  static objectItems(value: unknown): object[] {
    const objects: object[] = []
    for (const item of RowValues.listOrEmpty(value)) {
      if (typeof item === 'object' && item !== null) objects.push(item)
    }
    return objects
  }

  /** The text items of a list; a loose value counts as no item. */
  static textItems(value: unknown): string[] {
    const texts: string[] = []
    for (const item of RowValues.listOrEmpty(value)) {
      const text = RowValues.textOrNull(item)
      if (text !== null) texts.push(text)
    }
    return texts
  }

  /**
   * The shape of a read value, once, for the `switch` of whoever formats it:
   * the database document arrives with no type per field, and this is where
   * it is read.
   */
  static shapeOf(value: RowFormattableValue | null | undefined): RowValueShape {
    if (value === null || value === undefined) return { kind: 'empty' }
    if (value instanceof Date) return { kind: 'date', value }
    if (typeof value === 'string') return { kind: 'text', value }
    // The driver hands over numbers and booleans the field type does not
    // foresee (imported data, a value written by a script).
    if (typeof value === 'number' || typeof value === 'boolean')
      return { kind: 'scalar', value }
    if (Array.isArray(value)) return { kind: 'list', items: value }
    if (RowValues.isRowDocument(value)) return { kind: 'document', value }
    return { kind: 'other', value }
  }

  /** The value as a list: itself, or the loose value as a single item. */
  static listOf(value: RowFormattableValue): RowFormattableValue[] {
    if (Array.isArray(value)) return value
    return [value]
  }

  /** The item as a document (related row, group item), or `null`. */
  static documentOrNull(
    item: RowFormattableValue | null | undefined,
  ): Row | null {
    if (item === null || item === undefined) return null
    if (Array.isArray(item) || item instanceof Date) return null
    if (!RowValues.isRowDocument(item)) return null
    return item
  }

  /** The id of a reference: the trimmed text, or the document's text `_id`. */
  static refIdOf(value: unknown): string | null {
    if (typeof value === 'string') {
      if (value.trim().length > 0) return value.trim()
      return null
    }
    if (typeof value !== 'object' || value === null) return null
    if (!('_id' in value)) return null
    if (typeof value._id === 'string') return value._id
    return null
  }

  /** The text under `key` of a populated item (reaction), or `null`. */
  static textAt(item: RowFormattableValue, key: string): string | null {
    const entry = RowValues.entryAt(item, key)
    if (typeof entry === 'string') return entry
    return null
  }

  /** The number under `key` of a populated item (evaluation); `NaN` without it. */
  static numberAt(item: RowFormattableValue, key: string): number {
    return Number(RowValues.entryAt(item, key))
  }

  private static entryAt(item: RowFormattableValue, key: string): unknown {
    if (typeof item !== 'object' || item === null || Array.isArray(item))
      return undefined
    if (item instanceof Date) return undefined
    return Object.entries(item).find(([name]) => name === key)?.[1]
  }

  /** The text of a read value; `''` when the value is not text. */
  static text(value: RowFormattableValue | null | undefined): string {
    return RowValues.textOrNull(value) ?? ''
  }

  /** The texts of a read value: the loose text, or the list's text items. */
  static texts(value: RowFormattableValue | null | undefined): string[] {
    if (typeof value === 'string') return [value]
    if (!Array.isArray(value)) return []
    const texts: string[] = []
    for (const item of value) {
      if (typeof item === 'string') texts.push(item)
    }
    return texts
  }

  /**
   * The texts of a text field that stores a list as JSON
   * (`'["a","b"]'`); text that is not a JSON list counts as a single item.
   */
  static storedTexts(value: RowFormattableValue | null | undefined): string[] {
    const raw = RowValues.text(value).trim()
    if (!raw.startsWith('[')) return RowValues.texts(value)
    try {
      const parsed: unknown = JSON.parse(raw)
      if (!Array.isArray(parsed)) return RowValues.texts(value)
      const entries: unknown[] = parsed
      const texts: string[] = []
      for (const entry of entries) {
        if (typeof entry === 'string') texts.push(entry)
      }
      return texts
    } catch {
      return RowValues.texts(value)
    }
  }

  /**
   * The ids of a list of references: the raw id (non-empty, trimmed text)
   * or the `_id` of the populated document. A loose scalar does not count.
   */
  static refIds(value: RowFormattableValue | null | undefined): string[] {
    if (!Array.isArray(value)) return []
    const ids: string[] = []
    for (const item of value) {
      if (typeof item === 'string') {
        if (item.trim()) ids.push(item.trim())
        continue
      }
      if (typeof item === 'object' && item !== null && '_id' in item)
        ids.push(String(item._id))
    }
    return ids
  }

  /** The items of a value read as a list; `[]` when the value is not a list. */
  static items(value: RowFieldValue): RowFieldItem[] {
    if (!Array.isArray(value)) return []
    return value
  }

  /**
   * Narrows a field value to a FIELD_GROUP item: an object, and not a loose id
   * nor a list. `Array.isArray` alone leaves the `Array<string> |
   * Array<RowFieldGroupItem>` union standing, and then not even `.map` has a signature.
   */
  static isGroupItem(
    value: RowFieldGroupItemValue | RowFieldGroupItem,
  ): value is RowFieldGroupItem {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
  }

  /**
   * Narrows a field value to what fits INSIDE a FIELD_GROUP item:
   * a group does not nest a group, and the date there travels as ISO 8601.
   */
  static toGroupItemValue(value: RowWriteValue): RowFieldGroupItemValue {
    if (value instanceof Date) return value.toISOString()
    if (Array.isArray(value)) {
      const ids: string[] = []
      for (const item of value) {
        if (typeof item === 'string') ids.push(item)
      }
      return ids
    }
    return value
  }

  /**
   * Narrows a value READ from a row to a subdocument: that is how the
   * items of a FIELD_GROUP come back (with `_id`, `createdAt`), unlike the
   * write side, where the item is a `RowFieldGroupItem`.
   */
  static isRowDocument(value: RowFieldItem): value is Row {
    return (
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value) &&
      !(value instanceof Date) &&
      '_id' in value
    )
  }

  /**
   * Narrows an item read from a row to a file. A `Row` also has `_id`,
   * so `RowValues.isRowDocument` alone does not separate the two: what distinguishes the file is
   * the `url` + `originalName` pair. Mirror of the frontend guard.
   */
  static isStorageDocument(value: RowFieldItem): value is Storage {
    return (
      typeof value === 'object' &&
      value !== null &&
      'url' in value &&
      'originalName' in value
    )
  }

  /**
   * Narrows to the write document what the sandbox returned: the script may
   * have written anything into `doc`, and only what has the shape of a
   * field value goes back to the row. A date becomes ISO 8601; a loose object (a populated user, for
   * example) does not go back.
   */
  static toWriteValue(value: RowInferredValue): RowWriteValue {
    if (value instanceof Date) return value
    if (typeof value === 'number' || typeof value === 'boolean') {
      return String(value)
    }
    if (value === undefined) return null
    if (typeof value === 'string' || value === null) return value
    if (Array.isArray(value)) {
      const items: string[] = []
      for (const item of value) {
        if (typeof item === 'string') items.push(item)
        else if (typeof item === 'object' && item !== null && '_id' in item) {
          items.push(String(item._id))
        }
      }
      return items
    }
    return null
  }

  /**
   * The first non-empty text value of the row, in slug order, trimmed. It is
   * how the import matches the cell with the target table record; the list of
   * candidates belongs to each caller.
   */
  static displayValueOf(row: Row, slugs: readonly string[]): string | null {
    for (const slug of slugs) {
      const value = row[slug]
      if (typeof value === 'string' && value.trim()) return value.trim()
    }
    return null
  }
}
