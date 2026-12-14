/*
 * The domain vocabulary (`_standards/frontend.md` §8): each enum is the
 * `as const` object, the type and, when there is one, the list of values. Field
 * type and format come from the shared package. pt-BR labels live in
 * `labels.ts`.
 */
import { FIELD_TYPE, LOGGER_ACTION_TYPE } from '@lowcodejs/shared'
import type { ValueOf } from '@lowcodejs/shared'

// Vocabulary the backend also uses: it lives in `@lowcodejs/shared`
// (`_standards/architecture.md` §9). From here it is only re-exported, so the
// `#/lib/entity` imports stay the same.
export {
  AI_LLM_PROVIDER,
  AREA_CAPABILITY,
  CHAT_EVENT,
  CHAT_TOOL_DECISION,
  EXTENSION_TYPE,
  FIELD_FORMAT,
  FIELD_TYPE,
  FIELD_VALIDATION,
  GOOGLE_DOCUMENT_KIND,
  GOOGLE_DRIVE_MAX_FILES,
  JWT_TYPE,
  LOGGER_ACTION_TYPE,
  LOGGER_OBJECT_TYPE,
  MENU_ITEM_TYPE,
  NOTIFICATION_EVENT,
  NOTIFICATION_TYPE,
  PERMISSION_TARGET,
  REACTION_TYPE,
  RELATIONSHIP_ON_DELETE,
  ROLE,
  ROW_STATUS,
  SCHEMA_TYPE,
  TABLE_PERMISSION,
  TABLE_PROFILE,
  TABLE_STYLE,
  TABLE_TYPE,
  TOKEN_STATUS,
  USER_STATUS,
} from '@lowcodejs/shared'

export type FieldType = ValueOf<typeof FIELD_TYPE>
export const FIELD_TYPES: ReadonlyArray<FieldType> = Object.values(FIELD_TYPE)

// Chat tool name prefix, to know what to invalidate.
export const CHAT_TOOL_PREFIX = {
  TABLES: 'tables_',
  FIELDS: 'fields_',
  ROWS: 'rows_',
  FILES: 'files_',
  PROFILE: 'profile_',
} as const

// ============== LOGS / HISTORICO ==============

/**
 * Actions the MASTER turns on/off in the history through the settings screen.
 * Mirrors the backend `AUDIT_TOGGLEABLE_ACTIONS`. When off, the action stops being
 * recorded and disappears from the list, including what was already recorded.
 */
export const AUDIT_TOGGLEABLE_ACTIONS = [
  LOGGER_ACTION_TYPE.VIEW,
  LOGGER_ACTION_TYPE.CREATE,
  LOGGER_ACTION_TYPE.UPDATE,
  LOGGER_ACTION_TYPE.DELETE,
] as const

export type AuditToggleableAction = (typeof AUDIT_TOGGLEABLE_ACTIONS)[number]

// ============== SETUP WIZARD ==============
export const SETUP_STEPS = [
  'admin',
  'name',
  'database',
  'storage',
  'logos',
  'upload',
  'paging',
  'email',
] as const

/** Status of a file batch. Pair of the backend one. */
export const ROW_FILE_BATCH_STATUS = {
  PENDING: 'PENDING',
  RUNNING: 'RUNNING',
  COMPLETED: 'COMPLETED',
  /** At least one file became a record, and at least one failed. */
  PARTIAL: 'PARTIAL',
  FAILED: 'FAILED',
} as const

export const FILE_IMPORT_STEPS = [
  'upload',
  'name',
  'columns',
  'review',
  'progress',
] as const

export type FileImportStep = (typeof FILE_IMPORT_STEPS)[number]

export const FILE_IMPORT_STATUS = {
  PENDING: 'PENDING',
  RUNNING: 'RUNNING',
  COMPLETED: 'COMPLETED',
  PARTIAL: 'PARTIAL',
  FAILED: 'FAILED',
} as const

export const FILE_IMPORT_JOB_STEP = {
  CREATING_TABLE: 'CREATING_TABLE',
  CREATING_RELATED_TABLES: 'CREATING_RELATED_TABLES',
  IMPORTING_RECORDS: 'IMPORTING_RECORDS',
} as const

export const FILE_IMPORT_RELATION_MODE = {
  LINK_EXISTING: 'LINK_EXISTING',
  CREATE_NEW: 'CREATE_NEW',
} as const

export const FILE_IMPORT_ON_MISSING = {
  CREATE: 'CREATE',
  LEAVE_EMPTY: 'LEAVE_EMPTY',
} as const

/**
 * The separator travels as a **token**, never as the character.
 *
 * Zod `convertEmptyStringsToNull` decides "empty" with trim and runs before
 * the rules: `"\t"` and `"\n"` reached the backend as `null`, with no error
 * at all; choosing "Quebra de linha" produced a column **without** a separator and the
 * cell `"a\nb"` became a single tag. The pair is `TABLE_IMPORT_DELIMITER` in the
 * backend, which translates token ⇄ character at the edge.
 */
export const FILE_IMPORT_DELIMITER = {
  COMMA: 'COMMA',
  SEMICOLON: 'SEMICOLON',
  PIPE: 'PIPE',
  TAB: 'TAB',
  NEWLINE: 'NEWLINE',
} as const
