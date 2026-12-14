export const TABLE_TYPE = {
  TABLE: 'TABLE',
  FIELD_GROUP: 'FIELD_GROUP',
} as const

export type TableType = (typeof TABLE_TYPE)[keyof typeof TABLE_TYPE]

export const TABLE_TYPES: ReadonlyArray<TableType> = Object.values(TABLE_TYPE)

export const TABLE_STYLE = {
  LIST: 'LIST',
  GALLERY: 'GALLERY',
  DOCUMENT: 'DOCUMENT',
  CARD: 'CARD',
  MOSAIC: 'MOSAIC',
  KANBAN: 'KANBAN',
  FORUM: 'FORUM',
  CALENDAR: 'CALENDAR',
  GANTT: 'GANTT',
  FILES: 'FILES',
} as const

export type TableStyle = (typeof TABLE_STYLE)[keyof typeof TABLE_STYLE]

export const TABLE_STYLES: ReadonlyArray<TableStyle> =
  Object.values(TABLE_STYLE)

// Kept without the uppercase pattern: the values are the type names written in the
// tables' `_schema` (`String`, `Number`...), which `rowFieldSpecs` reads.
export const SCHEMA_TYPE = {
  NUMBER: 'Number',
  STRING: 'String',
  DATE: 'Date',
  BOOLEAN: 'Boolean',
  OBJECT_ID: 'ObjectId',
} as const

export type SchemaType = (typeof SCHEMA_TYPE)[keyof typeof SCHEMA_TYPE]

export const SCHEMA_TYPES: ReadonlyArray<SchemaType> =
  Object.values(SCHEMA_TYPE)

export const TABLE_PERMISSION = {
  // TABLE
  CREATE_TABLE: 'CREATE_TABLE',
  UPDATE_TABLE: 'UPDATE_TABLE',
  REMOVE_TABLE: 'REMOVE_TABLE',
  VIEW_TABLE: 'VIEW_TABLE',

  // FIELD
  CREATE_FIELD: 'CREATE_FIELD',
  UPDATE_FIELD: 'UPDATE_FIELD',
  REMOVE_FIELD: 'REMOVE_FIELD',
  VIEW_FIELD: 'VIEW_FIELD',

  // ROW
  CREATE_ROW: 'CREATE_ROW',
  UPDATE_ROW: 'UPDATE_ROW',
  REMOVE_ROW: 'REMOVE_ROW',
  VIEW_ROW: 'VIEW_ROW',

  // CSV: an action of its own; exporting also requires VIEW_ROW and importing
  // CREATE_ROW (decision #63).
  EXPORT_ROW_CSV: 'EXPORT_ROW_CSV',
  IMPORT_ROW_CSV: 'IMPORT_ROW_CSV',
} as const

export type TablePermission =
  (typeof TABLE_PERMISSION)[keyof typeof TABLE_PERMISSION]

export const TABLE_PERMISSIONS: ReadonlyArray<TablePermission> =
  Object.values(TABLE_PERMISSION)

// Fixed profiles of the table guests (collaboration).
export const TABLE_PROFILE = {
  OWNER: 'OWNER',
  ADMIN: 'ADMIN',
  EDITOR: 'EDITOR',
  CONTRIBUTOR: 'CONTRIBUTOR',
  VIEWER: 'VIEWER',
} as const

export type TableProfile = (typeof TABLE_PROFILE)[keyof typeof TABLE_PROFILE]

export const TABLE_PROFILES: ReadonlyArray<TableProfile> =
  Object.values(TABLE_PROFILE)
