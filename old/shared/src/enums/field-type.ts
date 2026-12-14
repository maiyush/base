/**
 * The closed vocabulary of field types of a dynamic table, the same on both
 * sides (_standards/architecture.md §10, typescript.md §4). The native ones
 * are created by the platform, never chosen by the user.
 */
export const FIELD_TYPE = {
  TEXT_SHORT: 'TEXT_SHORT',
  TEXT_LONG: 'TEXT_LONG',
  DROPDOWN: 'DROPDOWN',
  DATE: 'DATE',
  RELATIONSHIP: 'RELATIONSHIP',
  FILE: 'FILE',
  FIELD_GROUP: 'FIELD_GROUP',
  REACTION: 'REACTION',
  EVALUATION: 'EVALUATION',
  CATEGORY: 'CATEGORY',
  USER: 'USER',
  USER_GROUP: 'USER_GROUP',
  HTML_CONTENT: 'HTML_CONTENT',

  // NATIVE
  CREATOR: 'CREATOR',
  IDENTIFIER: 'IDENTIFIER',
  CREATED_AT: 'CREATED_AT',
  UPDATED_AT: 'UPDATED_AT',
  UPDATER: 'UPDATER',
  TRASHED_AT: 'TRASHED_AT',
  STATUS: 'STATUS',
} as const

export type FieldType = (typeof FIELD_TYPE)[keyof typeof FIELD_TYPE]

export const FIELD_TYPES: ReadonlyArray<FieldType> = Object.values(FIELD_TYPE)

/**
 * Native = created by the platform, never chosen by the user.
 *
 * Total over `FIELD_TYPE`: a new type in the enum forces saying which side it
 * is on, instead of silently entering the configurable list.
 */
const FIELD_TYPE_IS_NATIVE = {
  [FIELD_TYPE.TEXT_SHORT]: false,
  [FIELD_TYPE.TEXT_LONG]: false,
  [FIELD_TYPE.DROPDOWN]: false,
  [FIELD_TYPE.DATE]: false,
  [FIELD_TYPE.RELATIONSHIP]: false,
  [FIELD_TYPE.FILE]: false,
  [FIELD_TYPE.FIELD_GROUP]: false,
  [FIELD_TYPE.REACTION]: false,
  [FIELD_TYPE.EVALUATION]: false,
  [FIELD_TYPE.CATEGORY]: false,
  [FIELD_TYPE.USER]: false,
  [FIELD_TYPE.USER_GROUP]: false,
  [FIELD_TYPE.HTML_CONTENT]: false,

  [FIELD_TYPE.CREATOR]: true,
  [FIELD_TYPE.IDENTIFIER]: true,
  [FIELD_TYPE.CREATED_AT]: true,
  [FIELD_TYPE.UPDATED_AT]: true,
  [FIELD_TYPE.UPDATER]: true,
  [FIELD_TYPE.TRASHED_AT]: true,
  [FIELD_TYPE.STATUS]: true,
} as const satisfies Record<FieldType, boolean>

export const NATIVE_FIELD_TYPES: ReadonlyArray<FieldType> = FIELD_TYPES.filter(
  (type) => FIELD_TYPE_IS_NATIVE[type],
)

/** The types the user chooses: the enum of the create field body. */
export const CONFIGURABLE_FIELD_TYPES: ReadonlyArray<FieldType> =
  FIELD_TYPES.filter((type) => !FIELD_TYPE_IS_NATIVE[type])
