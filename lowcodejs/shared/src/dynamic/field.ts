import type { FieldFormat } from '../enums/field-format.js'
import { FIELD_TYPE } from '../enums/field-type.js'
import type { FieldType } from '../enums/field-type.js'

/**
 * The type of a dynamic table value, derived from the field definition
 * (_standards/architecture.md §10, typescript.md §2.1): the schema is built at
 * runtime, but from a closed vocabulary, so the value has a type.
 */

/**
 * The arity of each field type's value.
 *
 * `single` -> one text · `list` -> a list of text (ids, options, files) ·
 * `embedded` -> a list of FIELD_GROUP items · `relationship` -> a list of ids
 * (the client does not know the storage role and always sends a list) · `none` ->
 * the field only exists for rendering.
 */
export type RowFieldArity =
  'single' | 'list' | 'embedded' | 'relationship' | 'none'

export const ROW_FIELD_ARITY = {
  [FIELD_TYPE.TEXT_SHORT]: 'single',
  [FIELD_TYPE.TEXT_LONG]: 'single',
  [FIELD_TYPE.DATE]: 'single',

  [FIELD_TYPE.DROPDOWN]: 'list',
  [FIELD_TYPE.CATEGORY]: 'list',
  [FIELD_TYPE.FILE]: 'list',
  [FIELD_TYPE.USER]: 'list',
  [FIELD_TYPE.USER_GROUP]: 'list',
  [FIELD_TYPE.EVALUATION]: 'list',
  [FIELD_TYPE.REACTION]: 'list',

  [FIELD_TYPE.RELATIONSHIP]: 'relationship',
  [FIELD_TYPE.FIELD_GROUP]: 'embedded',

  // NATIVE
  [FIELD_TYPE.IDENTIFIER]: 'single',
  [FIELD_TYPE.CREATOR]: 'single',
  [FIELD_TYPE.UPDATER]: 'single',
  [FIELD_TYPE.CREATED_AT]: 'single',
  [FIELD_TYPE.UPDATED_AT]: 'single',
  [FIELD_TYPE.TRASHED_AT]: 'single',
  [FIELD_TYPE.STATUS]: 'single',

  [FIELD_TYPE.HTML_CONTENT]: 'none',
} as const satisfies Record<FieldType, RowFieldArity>

/**
 * Types the client does not send in the write payload: the server fills them
 * (native), they have their own route (reaction, rating) or only exist for rendering.
 * Total over `FieldType`: a new type goes here or into the payload, never silently.
 */
export const ROW_PAYLOAD_EXCLUDED = {
  [FIELD_TYPE.TEXT_SHORT]: false,
  [FIELD_TYPE.TEXT_LONG]: false,
  [FIELD_TYPE.DATE]: false,
  [FIELD_TYPE.DROPDOWN]: false,
  [FIELD_TYPE.CATEGORY]: false,
  [FIELD_TYPE.FILE]: false,
  [FIELD_TYPE.USER]: false,
  [FIELD_TYPE.USER_GROUP]: false,
  [FIELD_TYPE.RELATIONSHIP]: false,
  [FIELD_TYPE.FIELD_GROUP]: false,

  [FIELD_TYPE.REACTION]: true,
  [FIELD_TYPE.EVALUATION]: true,
  [FIELD_TYPE.HTML_CONTENT]: true,
  [FIELD_TYPE.IDENTIFIER]: true,
  [FIELD_TYPE.CREATOR]: true,
  [FIELD_TYPE.UPDATER]: true,
  [FIELD_TYPE.CREATED_AT]: true,
  [FIELD_TYPE.UPDATED_AT]: true,
  [FIELD_TYPE.TRASHED_AT]: true,
  [FIELD_TYPE.STATUS]: true,
} as const satisfies Record<FieldType, boolean>

/** The types the client actually sends. */
export type RowPayloadFieldType = {
  [K in FieldType]: (typeof ROW_PAYLOAD_EXCLUDED)[K] extends true ? never : K
}[FieldType]

/**
 * A value inside a FIELD_GROUP item. A group does not nest a group, a reaction nor a
 * rating, so the value here is never a list of items.
 *
 * Lists and items are mutable on purpose (`typescript.md` §7): the write path
 * builds the row document and the group item key by key before the
 * `RowRepository` writes it.
 */
export type FieldGroupItemValue = string | Array<string> | null

/** An item of a FIELD_GROUP list: subfield slug -> value. */
export type FieldGroupItem = Record<string, FieldGroupItemValue>

type FieldValueByArity = {
  single: string
  list: Array<string>
  embedded: Array<FieldGroupItem>
  relationship: Array<string>
  none: never
}

/** Each field type says exactly which value it accepts in the payload. */
export type FieldValueMap = {
  [K in RowPayloadFieldType]: FieldValueByArity[(typeof ROW_FIELD_ARITY)[K]]
}

/** A field's definition, what the schema builder needs to know about it. */
export type FieldDefinition = {
  readonly slug: string
  readonly type: FieldType
  readonly required: boolean
  readonly format: FieldFormat | null
  /** The subfields of a FIELD_GROUP; empty for the other types. */
  readonly group: ReadonlyArray<FieldDefinition>
}

/**
 * A cell value: a union discriminated by the field type. Whoever needs the
 * value does a `switch` on `type`, which is the declared type, and not `typeof`.
 */
export type FieldValue = {
  [T in RowPayloadFieldType]: {
    readonly type: T
    readonly value: FieldValueMap[T] | null
  }
}[RowPayloadFieldType]
