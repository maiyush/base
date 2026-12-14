import { m } from '#/paraglide/messages.js'
import type { DataDriver, ValueOf } from '@lowcodejs/shared'

import {
  AREA_CAPABILITY,
  FIELD_FORMAT,
  FIELD_TYPE,
  FIELD_VALIDATION,
  FILE_IMPORT_DELIMITER,
  FILE_IMPORT_ON_MISSING,
  MENU_ITEM_TYPE,
  ROLE,
  TABLE_PERMISSION,
  TABLE_PROFILE,
  TABLE_STYLE,
  USER_STATUS,
} from './entity'
import type {
  EXTENSION_TYPE,
  FILE_IMPORT_JOB_STEP,
  FieldType,
  FileImportStep,
  LOGGER_ACTION_TYPE,
  LOGGER_OBJECT_TYPE,
} from './entity'

/**
 * The label of a value: a function, not a string, to read the current language on the spot
 * (`i18n.md` §2). An options list uses `get label()` for the same reason: whoever
 * draws it reads the label in render.
 */
type Label = () => string

// Default labels of the native fields (mirrors the backend). Used as a placeholder
// in the native field label editor. Key = native field slug.
export const NATIVE_FIELD_LABEL_DEFAULTS: Record<string, Label> = {
  _id: m.fields_native_label_id,
  creator: m.fields_native_label_creator,
  createdAt: m.fields_native_label_created_at,
  updatedAt: m.fields_native_label_updated_at,
  updater: m.fields_native_label_updater,
  status: m.fields_native_label_status,
  trashedAt: m.fields_native_label_trashed_at,
}

// Options for the validations dropdown in the field editor. `types` lists the
// eligible types ([] = any type); `multipleOnly` requires field.multiple;
// `requiresConfig` marks rules with parameters (range/is-not). `async` marks
// rules that only validate on the backend (database); the front does not run them on submit.
export type FieldValidationOption = {
  readonly label: string
  readonly value: ValueOf<typeof FIELD_VALIDATION>
  readonly types: ReadonlyArray<FieldType>
  readonly multipleOnly?: boolean
  readonly requiresConfig: boolean
  readonly async: boolean
}

export const FIELD_VALIDATION_OPTIONS: ReadonlyArray<FieldValidationOption> = [
  {
    get label(): string {
      return m.fields_validation_not_empty()
    },
    value: FIELD_VALIDATION.NOT_EMPTY,
    types: [FIELD_TYPE.TEXT_SHORT, FIELD_TYPE.TEXT_LONG],
    requiresConfig: false,
    async: false,
  },
  {
    get label(): string {
      return m.fields_validation_is_email()
    },
    value: FIELD_VALIDATION.IS_EMAIL,
    types: [FIELD_TYPE.TEXT_SHORT],
    requiresConfig: false,
    async: false,
  },
  {
    get label(): string {
      return m.fields_validation_is_numeric()
    },
    value: FIELD_VALIDATION.IS_NUMERIC,
    types: [FIELD_TYPE.TEXT_SHORT],
    requiresConfig: false,
    async: false,
  },
  {
    get label(): string {
      return m.fields_validation_is_alpha_numeric()
    },
    value: FIELD_VALIDATION.IS_ALPHA_NUMERIC,
    types: [FIELD_TYPE.TEXT_SHORT],
    requiresConfig: false,
    async: false,
  },
  {
    get label(): string {
      return m.fields_validation_is_in_range()
    },
    value: FIELD_VALIDATION.IS_IN_RANGE,
    types: [FIELD_TYPE.TEXT_SHORT],
    requiresConfig: true,
    async: false,
  },
  {
    get label(): string {
      return m.fields_validation_is_iban()
    },
    value: FIELD_VALIDATION.IS_IBAN,
    types: [FIELD_TYPE.TEXT_SHORT],
    requiresConfig: false,
    async: false,
  },
  {
    get label(): string {
      return m.fields_validation_is_not()
    },
    value: FIELD_VALIDATION.IS_NOT,
    types: [FIELD_TYPE.TEXT_SHORT, FIELD_TYPE.TEXT_LONG],
    requiresConfig: true,
    async: false,
  },
  {
    get label(): string {
      return m.fields_validation_is_url()
    },
    value: FIELD_VALIDATION.IS_URL,
    types: [FIELD_TYPE.TEXT_SHORT],
    requiresConfig: false,
    async: false,
  },
  {
    get label(): string {
      return m.fields_validation_is_phone()
    },
    value: FIELD_VALIDATION.IS_PHONE,
    types: [FIELD_TYPE.TEXT_SHORT],
    requiresConfig: false,
    async: false,
  },
  {
    get label(): string {
      return m.fields_validation_is_cpf()
    },
    value: FIELD_VALIDATION.IS_CPF,
    types: [FIELD_TYPE.TEXT_SHORT],
    requiresConfig: false,
    async: false,
  },
  {
    get label(): string {
      return m.fields_validation_is_cnpj()
    },
    value: FIELD_VALIDATION.IS_CNPJ,
    types: [FIELD_TYPE.TEXT_SHORT],
    requiresConfig: false,
    async: false,
  },
  {
    get label(): string {
      return m.fields_validation_is_unique()
    },
    value: FIELD_VALIDATION.IS_UNIQUE,
    types: [FIELD_TYPE.TEXT_SHORT],
    requiresConfig: false,
    async: true,
  },
  {
    get label(): string {
      return m.fields_validation_are_unique_values()
    },
    value: FIELD_VALIDATION.ARE_UNIQUE_VALUES,
    types: [],
    multipleOnly: true,
    requiresConfig: false,
    async: true,
  },
  {
    get label(): string {
      return m.fields_validation_email_exists()
    },
    value: FIELD_VALIDATION.EMAIL_EXISTS,
    types: [FIELD_TYPE.TEXT_SHORT],
    requiresConfig: false,
    async: true,
  },
  {
    get label(): string {
      return m.fields_validation_user_exists()
    },
    value: FIELD_VALIDATION.USER_EXISTS,
    types: [FIELD_TYPE.TEXT_SHORT, FIELD_TYPE.USER],
    requiresConfig: false,
    async: true,
  },
  {
    get label(): string {
      return m.fields_validation_group_exists()
    },
    value: FIELD_VALIDATION.GROUP_EXISTS,
    types: [FIELD_TYPE.USER_GROUP],
    requiresConfig: false,
    async: true,
  },
]

export const EXTENSION_TYPE_LABEL: Record<
  (typeof EXTENSION_TYPE)[keyof typeof EXTENSION_TYPE],
  Label
> = {
  PLUGIN: m.extensions_type_plugin,
  MODULE: m.extensions_type_module,
  TOOL: m.extensions_type_tool,
}

export const TABLE_PROFILE_MAPPER: Record<string, Label> = {
  [TABLE_PROFILE.OWNER]: m.tables_profile_owner,
  [TABLE_PROFILE.ADMIN]: m.tables_profile_admin,
  [TABLE_PROFILE.EDITOR]: m.tables_profile_editor,
  [TABLE_PROFILE.CONTRIBUTOR]: m.tables_profile_contributor,
  [TABLE_PROFILE.VIEWER]: m.tables_profile_viewer,
} satisfies Record<ValueOf<typeof TABLE_PROFILE>, Label>

export const PERMISSION_LABEL_MAPPER: Record<string, Label> = {
  [TABLE_PERMISSION.CREATE_TABLE]: m.groups_permission_create_table,
  [TABLE_PERMISSION.UPDATE_TABLE]: m.groups_permission_update_table,
  [TABLE_PERMISSION.REMOVE_TABLE]: m.groups_permission_remove_table,
  [TABLE_PERMISSION.VIEW_TABLE]: m.groups_permission_view_table,
  [TABLE_PERMISSION.CREATE_FIELD]: m.groups_permission_create_field,
  [TABLE_PERMISSION.UPDATE_FIELD]: m.groups_permission_update_field,
  [TABLE_PERMISSION.REMOVE_FIELD]: m.groups_permission_remove_field,
  [TABLE_PERMISSION.VIEW_FIELD]: m.groups_permission_view_field,
  [TABLE_PERMISSION.CREATE_ROW]: m.groups_permission_create_row,
  [TABLE_PERMISSION.UPDATE_ROW]: m.groups_permission_update_row,
  [TABLE_PERMISSION.REMOVE_ROW]: m.groups_permission_remove_row,
  [TABLE_PERMISSION.VIEW_ROW]: m.groups_permission_view_row,
  [TABLE_PERMISSION.EXPORT_ROW_CSV]: m.groups_permission_export_row_csv,
  [TABLE_PERMISSION.IMPORT_ROW_CSV]: m.groups_permission_import_row_csv,
  [AREA_CAPABILITY.MANAGE_USERS]: m.groups_permission_manage_users,
  [AREA_CAPABILITY.MANAGE_MENU]: m.groups_permission_manage_menu,
  [AREA_CAPABILITY.MANAGE_USER_GROUPS]: m.groups_permission_manage_user_groups,
  [AREA_CAPABILITY.MANAGE_SETTINGS]: m.groups_permission_manage_settings,
  [AREA_CAPABILITY.MANAGE_TOOLS]: m.groups_permission_manage_tools,
  [AREA_CAPABILITY.MANAGE_PLUGINS]: m.groups_permission_manage_plugins,
  [AREA_CAPABILITY.MANAGE_CHAT]: m.groups_permission_manage_chat,
  [AREA_CAPABILITY.MANAGE_WORKSPACE]: m.groups_permission_manage_workspace,
  [AREA_CAPABILITY.USE_CLONE_TABLE]: m.groups_permission_use_clone_table,
  [AREA_CAPABILITY.USE_TABLE_IMPORT_EXPORT]:
    m.groups_permission_use_table_import_export,
  [AREA_CAPABILITY.USE_TEST_DATA_GENERATOR]:
    m.groups_permission_use_test_data_generator,
  [AREA_CAPABILITY.USE_INSTALLATION_IMPORT]:
    m.groups_permission_use_installation_import,
  [AREA_CAPABILITY.USE_PASSWORD_VAULT]: m.groups_permission_use_password_vault,
  [AREA_CAPABILITY.USE_BPM_MODELER]: m.groups_permission_use_bpm_modeler,
} satisfies Record<
  ValueOf<typeof TABLE_PERMISSION> | ValueOf<typeof AREA_CAPABILITY>,
  Label
>

// Descriptions of each permission/capability (QA request: "explain what each
// option does"). They mirror the backend seed descriptions.
export const PERMISSION_DESCRIPTION_MAPPER: Record<string, Label> = {
  [TABLE_PERMISSION.CREATE_TABLE]: m.groups_permission_create_table_description,
  [TABLE_PERMISSION.UPDATE_TABLE]: m.groups_permission_update_table_description,
  [TABLE_PERMISSION.REMOVE_TABLE]: m.groups_permission_remove_table_description,
  [TABLE_PERMISSION.VIEW_TABLE]: m.groups_permission_view_table_description,
  [TABLE_PERMISSION.CREATE_FIELD]: m.groups_permission_create_field_description,
  [TABLE_PERMISSION.UPDATE_FIELD]: m.groups_permission_update_field_description,
  [TABLE_PERMISSION.REMOVE_FIELD]: m.groups_permission_remove_field_description,
  [TABLE_PERMISSION.VIEW_FIELD]: m.groups_permission_view_field_description,
  [TABLE_PERMISSION.CREATE_ROW]: m.groups_permission_create_row_description,
  [TABLE_PERMISSION.UPDATE_ROW]: m.groups_permission_update_row_description,
  [TABLE_PERMISSION.REMOVE_ROW]: m.groups_permission_remove_row_description,
  [TABLE_PERMISSION.VIEW_ROW]: m.groups_permission_view_row_description,
  [TABLE_PERMISSION.EXPORT_ROW_CSV]:
    m.groups_permission_export_row_csv_description,
  [TABLE_PERMISSION.IMPORT_ROW_CSV]:
    m.groups_permission_import_row_csv_description,
  [AREA_CAPABILITY.MANAGE_USERS]: m.groups_permission_manage_users_description,
  [AREA_CAPABILITY.MANAGE_MENU]: m.groups_permission_manage_menu_description,
  [AREA_CAPABILITY.MANAGE_USER_GROUPS]:
    m.groups_permission_manage_user_groups_description,
  [AREA_CAPABILITY.MANAGE_SETTINGS]:
    m.groups_permission_manage_settings_description,
  [AREA_CAPABILITY.MANAGE_TOOLS]: m.groups_permission_manage_tools_description,
  [AREA_CAPABILITY.MANAGE_PLUGINS]:
    m.groups_permission_manage_plugins_description,
  [AREA_CAPABILITY.MANAGE_CHAT]: m.groups_permission_manage_chat_description,
  [AREA_CAPABILITY.MANAGE_WORKSPACE]:
    m.groups_permission_manage_workspace_description,
  [AREA_CAPABILITY.USE_CLONE_TABLE]:
    m.groups_permission_use_clone_table_description,
  [AREA_CAPABILITY.USE_TABLE_IMPORT_EXPORT]:
    m.groups_permission_use_table_import_export_description,
  [AREA_CAPABILITY.USE_TEST_DATA_GENERATOR]:
    m.groups_permission_use_test_data_generator_description,
  [AREA_CAPABILITY.USE_INSTALLATION_IMPORT]:
    m.groups_permission_use_installation_import_description,
  [AREA_CAPABILITY.USE_PASSWORD_VAULT]:
    m.groups_permission_use_password_vault_description,
  [AREA_CAPABILITY.USE_BPM_MODELER]:
    m.groups_permission_use_bpm_modeler_description,
} satisfies Record<
  ValueOf<typeof TABLE_PERMISSION> | ValueOf<typeof AREA_CAPABILITY>,
  Label
>

// ============== OPTIONS PARA SELECTS ==============
export const FIELD_TYPE_OPTIONS = [
  {
    get label(): string {
      return m.fields_type_text_short()
    },
    value: FIELD_TYPE.TEXT_SHORT,
  },
  {
    get label(): string {
      return m.fields_type_text_long()
    },
    value: FIELD_TYPE.TEXT_LONG,
  },
  {
    get label(): string {
      return m.fields_type_dropdown()
    },
    value: FIELD_TYPE.DROPDOWN,
  },
  {
    get label(): string {
      return m.fields_type_file()
    },
    value: FIELD_TYPE.FILE,
  },
  {
    get label(): string {
      return m.fields_type_date()
    },
    value: FIELD_TYPE.DATE,
  },
  {
    get label(): string {
      return m.fields_type_relationship()
    },
    value: FIELD_TYPE.RELATIONSHIP,
  },
  {
    get label(): string {
      return m.fields_type_field_group()
    },
    value: FIELD_TYPE.FIELD_GROUP,
  },
  {
    get label(): string {
      return m.fields_type_category()
    },
    value: FIELD_TYPE.CATEGORY,
  },
  {
    get label(): string {
      return m.fields_type_reaction()
    },
    value: FIELD_TYPE.REACTION,
  },
  {
    get label(): string {
      return m.fields_type_evaluation()
    },
    value: FIELD_TYPE.EVALUATION,
  },
  {
    get label(): string {
      return m.fields_type_user()
    },
    value: FIELD_TYPE.USER,
  },
  {
    get label(): string {
      return m.fields_type_user_group()
    },
    value: FIELD_TYPE.USER_GROUP,
  },
  {
    get label(): string {
      return m.fields_type_html_content()
    },
    value: FIELD_TYPE.HTML_CONTENT,
  },
] as const

export const TEXT_FORMAT_OPTIONS = [
  {
    get label(): string {
      return m.fields_format_alpha_numeric()
    },
    value: FIELD_FORMAT.ALPHA_NUMERIC,
  },
  {
    get label(): string {
      return m.fields_format_integer()
    },
    value: FIELD_FORMAT.INTEGER,
  },
  {
    get label(): string {
      return m.fields_format_decimal()
    },
    value: FIELD_FORMAT.DECIMAL,
  },
  {
    get label(): string {
      return m.fields_format_url()
    },
    value: FIELD_FORMAT.URL,
  },
  {
    get label(): string {
      return m.fields_format_email()
    },
    value: FIELD_FORMAT.EMAIL,
  },
  {
    get label(): string {
      return m.fields_format_password()
    },
    value: FIELD_FORMAT.PASSWORD,
  },
  {
    get label(): string {
      return m.fields_format_phone()
    },
    value: FIELD_FORMAT.PHONE,
  },
  { label: 'CNPJ', value: FIELD_FORMAT.CNPJ },
  { label: 'CPF', value: FIELD_FORMAT.CPF },
] as const

export const TEXT_LONG_FORMAT_OPTIONS = [
  {
    get label(): string {
      return m.fields_format_plain_text()
    },
    value: FIELD_FORMAT.PLAIN_TEXT,
  },
  {
    get label(): string {
      return m.fields_format_rich_text()
    },
    value: FIELD_FORMAT.RICH_TEXT,
  },
] as const

export const DATE_FORMAT_OPTIONS = [
  {
    get label(): string {
      return m.fields_format_dd_mm_yyyy()
    },
    value: FIELD_FORMAT.DD_MM_YYYY,
  },
  {
    get label(): string {
      return m.fields_format_mm_dd_yyyy()
    },
    value: FIELD_FORMAT.MM_DD_YYYY,
  },
  {
    get label(): string {
      return m.fields_format_yyyy_mm_dd()
    },
    value: FIELD_FORMAT.YYYY_MM_DD,
  },
  {
    get label(): string {
      return m.fields_format_dd_mm_yyyy_hh_mm_ss()
    },
    value: FIELD_FORMAT.DD_MM_YYYY_HH_MM_SS,
  },
  {
    get label(): string {
      return m.fields_format_mm_dd_yyyy_hh_mm_ss()
    },
    value: FIELD_FORMAT.MM_DD_YYYY_HH_MM_SS,
  },
  {
    get label(): string {
      return m.fields_format_yyyy_mm_dd_hh_mm_ss()
    },
    value: FIELD_FORMAT.YYYY_MM_DD_HH_MM_SS,
  },
  {
    get label(): string {
      return m.fields_format_dd_mm_yyyy_dash()
    },
    value: FIELD_FORMAT.DD_MM_YYYY_DASH,
  },
  {
    get label(): string {
      return m.fields_format_mm_dd_yyyy_dash()
    },
    value: FIELD_FORMAT.MM_DD_YYYY_DASH,
  },
  {
    get label(): string {
      return m.fields_format_yyyy_mm_dd_dash()
    },
    value: FIELD_FORMAT.YYYY_MM_DD_DASH,
  },
  {
    get label(): string {
      return m.fields_format_dd_mm_yyyy_hh_mm_ss_dash()
    },
    value: FIELD_FORMAT.DD_MM_YYYY_HH_MM_SS_DASH,
  },
  {
    get label(): string {
      return m.fields_format_mm_dd_yyyy_hh_mm_ss_dash()
    },
    value: FIELD_FORMAT.MM_DD_YYYY_HH_MM_SS_DASH,
  },
  {
    get label(): string {
      return m.fields_format_yyyy_mm_dd_hh_mm_ss_dash()
    },
    value: FIELD_FORMAT.YYYY_MM_DD_HH_MM_SS_DASH,
  },
] as const

export const MENU_ITEM_TYPE_OPTIONS = [
  {
    get label(): string {
      return m.menus_type_table()
    },
    value: MENU_ITEM_TYPE.TABLE,
  },
  {
    get label(): string {
      return m.menus_type_page()
    },
    value: MENU_ITEM_TYPE.PAGE,
  },
  {
    get label(): string {
      return m.menus_type_form()
    },
    value: MENU_ITEM_TYPE.FORM,
  },
  {
    get label(): string {
      return m.menus_type_external()
    },
    value: MENU_ITEM_TYPE.EXTERNAL,
  },
  {
    get label(): string {
      return m.menus_type_separator()
    },
    value: MENU_ITEM_TYPE.SEPARATOR,
  },
  {
    get label(): string {
      return m.menus_type_extension_module()
    },
    value: MENU_ITEM_TYPE.EXTENSION_MODULE,
  },
] as const

export const TABLE_STYLE_OPTIONS = [
  {
    get label(): string {
      return m.tables_style_list()
    },
    value: TABLE_STYLE.LIST,
  },
  {
    get label(): string {
      return m.tables_style_gallery()
    },
    value: TABLE_STYLE.GALLERY,
  },
  {
    get label(): string {
      return m.tables_style_document()
    },
    value: TABLE_STYLE.DOCUMENT,
  },
  {
    get label(): string {
      return m.tables_style_card()
    },
    value: TABLE_STYLE.CARD,
  },
  {
    get label(): string {
      return m.tables_style_mosaic()
    },
    value: TABLE_STYLE.MOSAIC,
  },
  {
    get label(): string {
      return m.tables_style_kanban()
    },
    value: TABLE_STYLE.KANBAN,
  },
  {
    get label(): string {
      return m.tables_style_forum()
    },
    value: TABLE_STYLE.FORUM,
  },
  {
    get label(): string {
      return m.tables_style_calendar()
    },
    value: TABLE_STYLE.CALENDAR,
  },
  {
    get label(): string {
      return m.tables_style_gantt()
    },
    value: TABLE_STYLE.GANTT,
  },
  {
    get label(): string {
      return m.tables_style_files()
    },
    value: TABLE_STYLE.FILES,
  },
] as const

/**
 * The languages settings and setup offer. They stay together because both
 * screens offered the same list with the label written in two ways.
 */
export const LOCALE_OPTIONS = [
  { label: 'Português (Brasil)', value: 'pt-br' },
  { label: 'English (United States)', value: 'en-us' },
] as const

/**
 * The page sizes pagination, settings and setup offer.
 * Label equals value today, but `Select` needs the list to draw the
 * list and resolve the trigger label.
 */
export const PER_PAGE_OPTIONS = [
  { label: '10', value: '10' },
  { label: '20', value: '20' },
  { label: '30', value: '30' },
  { label: '40', value: '40' },
  { label: '50', value: '50' },
] as const

/** The label of `value` in a select options list; outside it, the value. */
export function optionLabel(
  options: ReadonlyArray<{ readonly value: string; readonly label: string }>,
  value: string,
): string {
  return options.find((option) => option.value === value)?.label || value
}

export const USER_GROUP_MAPPER = {
  [ROLE.ADMINISTRATOR]: m.users_group_administrator,
  [ROLE.REGISTERED]: m.users_group_registered,
  [ROLE.MANAGER]: m.users_group_manager,
  [ROLE.MASTER]: m.users_group_master,
} satisfies Record<ValueOf<typeof ROLE>, Label>

export const USER_STATUS_MAPPER = {
  [USER_STATUS.ACTIVE]: m.users_status_active,
  [USER_STATUS.INACTIVE]: m.users_status_inactive,
} satisfies Record<ValueOf<typeof USER_STATUS>, Label>

export const LOGGER_ACTION_LABEL: Record<
  (typeof LOGGER_ACTION_TYPE)[keyof typeof LOGGER_ACTION_TYPE],
  Label
> = {
  VIEW: m.logs_action_view,
  CREATE: m.logs_action_create,
  UPDATE: m.logs_action_update,
  DELETE: m.logs_action_delete,
  ARCHIVE: m.logs_action_archive,
  TRASH: m.logs_action_trash,
  RESTORE: m.logs_action_restore,
  AI_CALL: m.logs_action_ai_call,
  AI_RESPONSE: m.logs_action_ai_response,
}

export const LOGGER_OBJECT_LABEL: Record<
  (typeof LOGGER_OBJECT_TYPE)[keyof typeof LOGGER_OBJECT_TYPE],
  Label
> = {
  TABLE: m.logs_object_table,
  FIELD: m.logs_object_field,
  ROW: m.logs_object_row,
  MENU: m.logs_object_menu,
  USER: m.logs_object_user,
  EXTENSION: m.logs_object_extension,
  GROUP_FIELD: m.logs_object_group_field,
  GROUP_ROW: m.logs_object_group_row,
  PAGE: m.logs_object_page,
  PERMISSION: m.logs_object_permission,
  PROFILE: m.logs_object_profile,
  SETTING: m.logs_object_setting,
  SETUP: m.logs_object_setup,
  STORAGE: m.logs_object_storage,
  USER_GROUP: m.logs_object_user_group,
  AI_TOOL: m.logs_object_ai_tool,
  WORKSPACE: m.logs_object_workspace,
}

export const SETUP_STEP_LABELS = {
  admin: m.setup_step_admin,
  name: m.setup_step_name,
  database: m.setup_step_database,
  storage: m.setup_step_storage,
  logos: m.setup_step_logos,
  upload: m.setup_step_upload,
  paging: m.setup_step_paging,
  email: m.setup_step_email,
} satisfies Record<string, Label>

/** Label of the data tables database, total over `DataDriver`. */
export const DATA_DRIVER_LABELS = {
  mongo: 'MongoDB',
  postgres: 'PostgreSQL',
} as const satisfies Record<DataDriver, string>

/**
 * Label of a group: the display name of the system groups comes from
 * `USER_GROUP_MAPPER`; the others use their own name.
 */
export function resolveGroupName(group: {
  slug: string
  name: string
}): string {
  for (const [slug, label] of Object.entries(USER_GROUP_MAPPER)) {
    if (slug === group.slug) return label()
  }
  return group.name
}

/** One of the four fixed groups (MASTER/ADMINISTRATOR/MANAGER/REGISTERED). */
export function isSystemGroup(group: { slug: string }): boolean {
  return Object.keys(USER_GROUP_MAPPER).includes(group.slug)
}

export const FILE_IMPORT_STEP_LABELS = {
  upload: m.import_step_upload,
  name: m.import_step_name,
  columns: m.import_step_columns,
  review: m.import_step_review,
  progress: m.import_step_progress,
} as const satisfies Record<FileImportStep, Label>

/** Step 5 sub-steps with a check, in the order the worker goes through them. */
export const FILE_IMPORT_JOB_STEP_LABELS = {
  CREATING_TABLE: m.import_job_step_creating_table,
  CREATING_RELATED_TABLES: m.import_job_step_creating_related_tables,
  IMPORTING_RECORDS: m.import_job_step_importing_records,
} as const satisfies Record<ValueOf<typeof FILE_IMPORT_JOB_STEP>, Label>

/** What to do when the column related record does not exist. */
export const FILE_IMPORT_ON_MISSING_OPTIONS = [
  {
    value: FILE_IMPORT_ON_MISSING.CREATE,
    get label(): string {
      return m.import_on_missing_create()
    },
  },
  {
    value: FILE_IMPORT_ON_MISSING.LEAVE_EMPTY,
    get label(): string {
      return m.import_on_missing_leave_empty()
    },
  },
] as const

/** Separators offered in the Tags panel and the multiple relationship panel. */
export const FILE_IMPORT_DELIMITER_OPTIONS = [
  {
    get label(): string {
      return m.import_delimiter_comma_option()
    },
    value: FILE_IMPORT_DELIMITER.COMMA,
  },
  {
    get label(): string {
      return m.import_delimiter_semicolon_option()
    },
    value: FILE_IMPORT_DELIMITER.SEMICOLON,
  },
  {
    get label(): string {
      return m.import_delimiter_pipe_option()
    },
    value: FILE_IMPORT_DELIMITER.PIPE,
  },
  {
    get label(): string {
      return m.import_delimiter_tab()
    },
    value: FILE_IMPORT_DELIMITER.TAB,
  },
  {
    get label(): string {
      return m.import_delimiter_newline()
    },
    value: FILE_IMPORT_DELIMITER.NEWLINE,
  },
] as const

/** Name of the separator detected in the file, to display without the raw token. */
export const FILE_IMPORT_DELIMITER_LABEL = {
  COMMA: m.import_delimiter_comma,
  SEMICOLON: m.import_delimiter_semicolon,
  PIPE: m.import_delimiter_pipe,
  TAB: m.import_delimiter_tab,
  NEWLINE: m.import_delimiter_newline,
} as const satisfies Record<ValueOf<typeof FILE_IMPORT_DELIMITER>, Label>
