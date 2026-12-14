import { m } from '#/paraglide/messages.js'
import type { PaginationMeta, ValueOf } from '@lowcodejs/shared'

import {
  FIELD_TYPE,
  LOGGER_ACTION_TYPE,
  ROW_FILE_BATCH_STATUS,
  TABLE_PERMISSION,
} from './entity'
import type { AuditToggleableAction, FieldType } from './entity'

export const TABLE_NAME_REGEX =
  /^[a-zA-ZáàâãéèêíïóôõöúçÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇ0-9\s\-_]+$/

export const MetaDefault: PaginationMeta = {
  total: 1,
  perPage: 50,
  page: 1,
  lastPage: 1,
  firstPage: 1,
}

// Types that render the selected ones as chips when `multiple`; the only ones
// where `field.visibleChipsLimit` (the "+N" summary) has an effect. `ReadonlyArray<
// string>` because the type arrives from the forms as a loose string; the `satisfies`
// keeps the elements tied to the enum.
export const CHIPS_LIMIT_FIELD_TYPES: ReadonlyArray<string> = [
  FIELD_TYPE.DROPDOWN,
  FIELD_TYPE.RELATIONSHIP,
  FIELD_TYPE.USER,
  FIELD_TYPE.USER_GROUP,
] satisfies ReadonlyArray<FieldType>

// The 12 table actions that can be bound, in display order.
export const TABLE_PERMISSION_ACTIONS = [
  TABLE_PERMISSION.VIEW_TABLE,
  TABLE_PERMISSION.UPDATE_TABLE,
  TABLE_PERMISSION.CREATE_FIELD,
  TABLE_PERMISSION.UPDATE_FIELD,
  TABLE_PERMISSION.REMOVE_FIELD,
  TABLE_PERMISSION.VIEW_FIELD,
  TABLE_PERMISSION.CREATE_ROW,
  TABLE_PERMISSION.UPDATE_ROW,
  TABLE_PERMISSION.REMOVE_ROW,
  TABLE_PERMISSION.VIEW_ROW,
  TABLE_PERMISSION.EXPORT_ROW_CSV,
  TABLE_PERMISSION.IMPORT_ROW_CSV,
] as const

/**
 * The `TABLE_PERMISSION_ACTIONS` actions grouped by target, in the order the
 * table detail and edit show them. Presentation only: the payload is still
 * the flat `permissions[action]` map.
 */
export const TABLE_PERMISSION_GROUPS = [
  {
    get label(): string {
      return m.tables_permission_group_table()
    },
    actions: [TABLE_PERMISSION.VIEW_TABLE, TABLE_PERMISSION.UPDATE_TABLE],
  },
  {
    get label(): string {
      return m.tables_permission_group_field()
    },
    actions: [
      TABLE_PERMISSION.CREATE_FIELD,
      TABLE_PERMISSION.UPDATE_FIELD,
      TABLE_PERMISSION.REMOVE_FIELD,
      TABLE_PERMISSION.VIEW_FIELD,
    ],
  },
  {
    get label(): string {
      return m.tables_permission_group_row()
    },
    actions: [
      TABLE_PERMISSION.CREATE_ROW,
      TABLE_PERMISSION.UPDATE_ROW,
      TABLE_PERMISSION.REMOVE_ROW,
      TABLE_PERMISSION.VIEW_ROW,
      TABLE_PERMISSION.EXPORT_ROW_CSV,
      TABLE_PERMISSION.IMPORT_ROW_CSV,
    ],
  },
] as const

export const PASSWORD_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*(),.?":{}|<>])/

/**
 * An action without its own key in `/settings`, which turns on and off with another.
 * Mirrors the backend `AUDIT_ACTION_TOGGLED_BY`.
 */
export const AUDIT_ACTION_TOGGLED_BY: Partial<
  Record<
    (typeof LOGGER_ACTION_TYPE)[keyof typeof LOGGER_ACTION_TYPE],
    AuditToggleableAction
  >
> = {
  [LOGGER_ACTION_TYPE.ARCHIVE]: LOGGER_ACTION_TYPE.DELETE,
  [LOGGER_ACTION_TYPE.TRASH]: LOGGER_ACTION_TYPE.DELETE,
  [LOGGER_ACTION_TYPE.RESTORE]: LOGGER_ACTION_TYPE.UPDATE,
}

/** Historical behavior: the three write actions are recorded, view is not. */
export const AUDIT_LOG_ACTIONS_DEFAULT: Array<AuditToggleableAction> = [
  LOGGER_ACTION_TYPE.CREATE,
  LOGGER_ACTION_TYPE.UPDATE,
  LOGGER_ACTION_TYPE.DELETE,
]

export const SETUP_NEXT_STEP = {
  admin: 'name',
  name: 'database',
  database: 'storage',
  storage: 'logos',
  logos: 'upload',
  upload: 'paging',
  paging: 'email',
  email: null,
} as const

// ── Table import from a file ────────────────────────────

/**
 * Accepted formats. Legacy `.xls` is left out: it is another file format
 * (BIFF), only SheetJS reads it, and its npm version is stale with CVEs. The
 * backend refuses it with its own message asking to save as `.xlsx`.
 */
export const FILE_IMPORT_ACCEPT = '.csv,.xlsx'

export const FILE_IMPORT_MAX_SIZE = 25 * 1024 * 1024

/**
 * File batch: one record per uploaded file.
 *
 * Both caps are the business rule, and the backend checks them again; these
 * exist here to refuse before uploading 100 MB for nothing.
 */
export const ROW_FILE_BATCH_MAX_FILES = 500

export const ROW_FILE_BATCH_MAX_SIZE = 100 * 1024 * 1024

/**
 * Only `.zip`. RAR, 7z and BZ2 would require an external binary in the backend
 * Dockerfiles, and `unrar` has a restrictive license.
 */
export const ROW_FILE_BATCH_ARCHIVE_ACCEPT = '.zip'

/**
 * The extension, without the dot and without becoming a list.
 *
 * Separate from `accept` on purpose: the day `accept` becomes
 * `'.zip,.7z'`, an `endsWith(ACCEPT)` would always be false and every `.zip`
 * would go down the loose file path, silently.
 */
export const ROW_FILE_BATCH_ARCHIVE_EXTENSION = 'zip'

/**
 * The statuses where the batch stopped changing; polling turns off on them.
 *
 * Typed by the enum, not `Array<string>`: with the wide annotation, `.includes()`
 * accepted any text and a new status did not break compilation
 * anywhere.
 */
export const ROW_FILE_BATCH_SETTLED: Array<
  ValueOf<typeof ROW_FILE_BATCH_STATUS>
> = [
  ROW_FILE_BATCH_STATUS.COMPLETED,
  ROW_FILE_BATCH_STATUS.PARTIAL,
  ROW_FILE_BATCH_STATUS.FAILED,
]

/** Fixed limit of rows shown in the preview of steps 2, 3 and 4. */
export const FILE_IMPORT_PREVIEW_ROWS = 50

/** How many raw rows step 2 offers to pick the header. */
export const FILE_IMPORT_HEADER_CANDIDATES = 8

/**
 * Types the step 3 dropdown hides.
 *
 * None of them can be built from a spreadsheet cell: `FILE` needs an
 * upload, `USER`/`USER_GROUP` a person id, `REACTION`/`EVALUATION`
 * interaction, `FIELD_GROUP` a subtable and `HTML_CONTENT` fixed
 * content. `CATEGORY` is left out because it is a tree, and a spreadsheet is flat;
 * whoever wants a hierarchical taxonomy creates the field afterwards.
 */
export const FILE_IMPORT_BLOCKED_TYPES: Array<string> = [
  FIELD_TYPE.FILE,
  FIELD_TYPE.FIELD_GROUP,
  FIELD_TYPE.REACTION,
  FIELD_TYPE.EVALUATION,
  FIELD_TYPE.USER,
  FIELD_TYPE.USER_GROUP,
  FIELD_TYPE.HTML_CONTENT,
  FIELD_TYPE.CATEGORY,
] satisfies Array<FieldType>

/**
 * Above this the screen warns that Selection is not the right type, without blocking: it is
 * a guess about the data, and whoever knows the data is the one importing.
 */
export const FILE_IMPORT_SELECT_WARN_THRESHOLD = 200
