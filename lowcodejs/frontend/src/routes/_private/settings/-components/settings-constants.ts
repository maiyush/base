import type React from 'react'
import type { UseFormReturn } from 'react-hook-form'

import { FormSchema } from '#/integrations/react-hook-form/form-schema'
import { AUDIT_LOG_ACTIONS_DEFAULT } from '#/lib/constant'
import { AUDIT_TOGGLEABLE_ACTIONS } from '#/lib/entity'
import type { AuditToggleableAction } from '#/lib/entity'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorSettingShowResponse,
  AdministratorWorkspaceShowResponse,
  Merge,
} from '@lowcodejs/shared'
import { TEMPLATE_DEFAULT_ID, storageDriver, z } from '@lowcodejs/shared'

/** A numeric input of the screen: text that must be a positive number. */
function positiveNumberText(): z.ZodString {
  return FormSchema.text(20).refine(
    (value) => {
      if (value === '') return true
      const parsed = Number(value)
      return Number.isFinite(parsed) && parsed > 0
    },
    { params: { rule: 'positiveNumber' } },
  )
}

/**
 * A settings screen URL, absolute http(s) when filled in. Without the rule,
 * the input `type="url"` was the only check: with `noValidate` on the form an
 * invalid value only came back as a 422 from the API.
 */
function settingUrl(): z.ZodString {
  return FormSchema.text(2048).refine(
    (value) => {
      if (value === '') return true
      if (!URL.canParse(value)) return false

      const { protocol } = new URL(value)
      return protocol === 'http:' || protocol === 'https:'
    },
    { params: { rule: 'httpUrl' } },
  )
}

/**
 * The Settings screen; the body is `AdministratorSettingUpdateValidator`.
 *
 * It is the **form shape**, not the request body one: the numeric fields
 * arrive as `<input>` text and are converted on submit, every free text is
 * optional (an empty one passes: making it required refused the whole screen
 * on fields nobody fills in, silently on the S3 ones the `local` driver does
 * not draw), and the five `*File` belong to the file picker; they never travel
 * in the body, because the image goes up through the multipart flow and only
 * the resulting URL is sent. An empty file URL is `null` (`nullableText`), not
 * `''`, which would travel in the body and **erase** the stored logo.
 */
export const SettingUpdateFormValidator = z.object({
  SYSTEM_NAME: z.string().trim().min(1).max(100),
  SYSTEM_DESCRIPTION: FormSchema.text(200),
  LOCALE: z.string().trim().min(1).max(255),

  STORAGE_DRIVER: storageDriver(),
  STORAGE_ENDPOINT: FormSchema.text(2048),
  STORAGE_REGION: FormSchema.text(),
  STORAGE_BUCKET: FormSchema.text(),
  STORAGE_ACCESS_KEY: FormSchema.text(),
  STORAGE_SECRET_KEY: FormSchema.text(),

  LOGO_SMALL_URL: FormSchema.nullableText(2048),
  LOGO_LARGE_URL: FormSchema.nullableText(2048),
  LOGO_SMALL_DARK_URL: FormSchema.nullableText(2048),
  LOGO_LARGE_DARK_URL: FormSchema.nullableText(2048),
  LOGIN_BACKGROUND_URL: FormSchema.nullableText(2048),

  FILE_UPLOAD_MAX_SIZE: positiveNumberText(),
  FILE_UPLOAD_MAX_FILES_PER_UPLOAD: positiveNumberText(),
  FILE_UPLOAD_ACCEPTED: FormSchema.text(2048),
  PAGINATION_PER_PAGE: positiveNumberText(),

  EMAIL_PROVIDER_HOST: FormSchema.text(),
  EMAIL_PROVIDER_PORT: FormSchema.text(20),
  EMAIL_PROVIDER_USER: FormSchema.text(),
  EMAIL_PROVIDER_PASSWORD: FormSchema.text(),
  EMAIL_PROVIDER_FROM: FormSchema.text(),

  OPENAI_API_KEY: FormSchema.text(),
  OPENAI_MODEL: FormSchema.text(),
  AI_ASSISTANT_ENABLED: z.boolean(),
  CHAT_HISTORY_ENABLED: z.boolean(),
  AI_LLM_PROVIDER: FormSchema.text(),
  LLM_API_KEY: FormSchema.text(),
  LLM_MODEL: FormSchema.text(),
  LLM_BASE_URL: settingUrl(),

  MCP_SERVER_URL: settingUrl(),
  MCP_SERVER_TOKEN: FormSchema.text(),
  MCP_LOWCODE_API_URL: settingUrl(),

  AUDIT_LOG_ACTIONS: z.array(z.enum(AUDIT_TOGGLEABLE_ACTIONS)),

  // It was missing from the schema, and a Zod object drops undeclared keys: the
  // "Modelo de Tabelas" card selection vanished from the resolver output and the
  // payload went out without the key. The card never saved, silently.
  MODEL_CLONE_TABLES: z.array(FormSchema.text()),

  REPOSITORY_ENABLED: z.boolean(),
  REPOSITORY_URL: settingUrl(),
  REPOSITORY_CATALOG_PUBLISHED: z.boolean(),

  GOOGLE_DRIVE_ENABLED: z.boolean(),
  GOOGLE_CLIENT_ID: FormSchema.text(),
  GOOGLE_API_KEY: FormSchema.text(),
  GOOGLE_APP_ID: FormSchema.text(64),

  TEMPLATE: FormSchema.text(64),
  TEMPLATE_PRIMARY_COLOR: FormSchema.text(16),
  TEMPLATE_RADIUS: FormSchema.text(16),
  TEMPLATE_FONT_SANS: FormSchema.text(64),

  logoSmallFile: FormSchema.fileList(),
  logoLargeFile: FormSchema.fileList(),
  logoSmallDarkFile: FormSchema.fileList(),
  logoLargeDarkFile: FormSchema.fileList(),
  loginBackgroundFile: FormSchema.fileList(),
})

/**
 * Installation that publishes the apps catalog. Mirrors the backend default.
 * It is the address of the central installation **API**, not the site — the catalog is
 * read server to server.
 */
export const REPOSITORY_DEFAULT_URL = 'https://api.net.lowcodejs.org'

/** The adjustment select value that means "what the template defines". */
export const TEMPLATE_INHERIT = 'inherit'

/**
 * Credential field text. `GET /setting` no longer returns the value, only
 * which credentials are saved, so the field opens empty and must say
 * that empty means "keep the current one" -- not "erase".
 */
export function secretPlaceholder(
  isConfigured: boolean | undefined,
  fallback: string,
): string {
  if (isConfigured) return m.settings_secret_configured_placeholder()
  return fallback
}

/**
 * The public catalog switch shows only to MASTER in the default
 * workspace: it is the only Setting the anonymous route reads, and `PUT /setting` answers
 * 403 to any other role (F7-08). On the installation (null `workspace`) the
 * Setting is another one, and turning it on there would publish nothing.
 */
export function canPublishRepositoryCatalog(
  master: boolean,
  workspace: Pick<AdministratorWorkspaceShowResponse, 'isDefault'> | null,
): boolean {
  return master && workspace?.isDefault === true
}

/**
 * The form values: numbers as text (the `<input>`), and the file picker
 * `*File`s. Written by hand, not `Infer` from
 * `SettingUpdateFormValidator`: the schema reads the files with `z.custom` and the
 * audit actions as `string`, and `Infer` would swap `File` and
 * `AuditToggleableAction` for `any` and `string`.
 */
export type SettingUpdateFormValues = Merge<
  {
    SYSTEM_NAME: string
    SYSTEM_DESCRIPTION: string
    LOCALE: string
    STORAGE_DRIVER: 'local' | 's3'
    STORAGE_ENDPOINT: string
    STORAGE_REGION: string
    STORAGE_BUCKET: string
    STORAGE_ACCESS_KEY: string
    STORAGE_SECRET_KEY: string
    LOGO_SMALL_URL: string | null
    LOGO_LARGE_URL: string | null
    LOGO_SMALL_DARK_URL: string | null
    LOGO_LARGE_DARK_URL: string | null
    LOGIN_BACKGROUND_URL: string | null
    FILE_UPLOAD_MAX_SIZE: string
    FILE_UPLOAD_MAX_FILES_PER_UPLOAD: string
    FILE_UPLOAD_ACCEPTED: string
    PAGINATION_PER_PAGE: string
    MODEL_CLONE_TABLES: Array<string>
    EMAIL_PROVIDER_HOST: string
    EMAIL_PROVIDER_PORT: string
    EMAIL_PROVIDER_USER: string
    EMAIL_PROVIDER_PASSWORD: string
    EMAIL_PROVIDER_FROM: string
    OPENAI_API_KEY: string
    AI_ASSISTANT_ENABLED: boolean
    CHAT_HISTORY_ENABLED: boolean
    AUDIT_LOG_ACTIONS: Array<AuditToggleableAction>
    MCP_SERVER_URL: string
    MCP_SERVER_TOKEN: string
    MCP_LOWCODE_API_URL: string
    OPENAI_MODEL: string
    AI_LLM_PROVIDER: string
    LLM_API_KEY: string
    LLM_MODEL: string
    LLM_BASE_URL: string
    REPOSITORY_ENABLED: boolean
    REPOSITORY_URL: string
    REPOSITORY_CATALOG_PUBLISHED: boolean
    GOOGLE_DRIVE_ENABLED: boolean
    GOOGLE_CLIENT_ID: string
    GOOGLE_API_KEY: string
    GOOGLE_APP_ID: string
    TEMPLATE: string
    TEMPLATE_PRIMARY_COLOR: string
    TEMPLATE_RADIUS: string
    TEMPLATE_FONT_SANS: string
  },
  {
    logoSmallFile: Array<File>
    logoLargeFile: Array<File>
    logoSmallDarkFile: Array<File>
    logoLargeDarkFile: Array<File>
    loginBackgroundFile: Array<File>
  }
>

export const settingUpdateFormDefaultValues: SettingUpdateFormValues = {
  SYSTEM_NAME: 'LowCodeJs',
  SYSTEM_DESCRIPTION: 'Plataforma Oficial',
  LOCALE: 'pt-br',
  STORAGE_DRIVER: 'local',
  STORAGE_ENDPOINT: '',
  STORAGE_REGION: 'us-east-1',
  STORAGE_BUCKET: '',
  STORAGE_ACCESS_KEY: '',
  STORAGE_SECRET_KEY: '',
  LOGO_SMALL_URL: null,
  LOGO_LARGE_URL: null,
  LOGO_SMALL_DARK_URL: null,
  LOGO_LARGE_DARK_URL: null,
  LOGIN_BACKGROUND_URL: null,
  FILE_UPLOAD_MAX_SIZE: '10485760',
  FILE_UPLOAD_MAX_FILES_PER_UPLOAD: '5',
  FILE_UPLOAD_ACCEPTED: 'pdf;csv;png;jpeg;jpg;webp',
  PAGINATION_PER_PAGE: '50',
  MODEL_CLONE_TABLES: [],
  EMAIL_PROVIDER_HOST: '',
  EMAIL_PROVIDER_PORT: '',
  EMAIL_PROVIDER_USER: '',
  EMAIL_PROVIDER_PASSWORD: '',
  EMAIL_PROVIDER_FROM: '',
  OPENAI_API_KEY: '',
  AI_ASSISTANT_ENABLED: false,
  CHAT_HISTORY_ENABLED: false,
  AUDIT_LOG_ACTIONS: AUDIT_LOG_ACTIONS_DEFAULT,
  MCP_SERVER_URL: '',
  MCP_SERVER_TOKEN: '',
  MCP_LOWCODE_API_URL: '',
  OPENAI_MODEL: 'gpt-4.1-nano',
  AI_LLM_PROVIDER: 'openai',
  LLM_API_KEY: '',
  LLM_MODEL: 'gpt-4.1-nano',
  LLM_BASE_URL: 'http://127.0.0.1:11434/v1',
  REPOSITORY_ENABLED: true,
  REPOSITORY_URL: REPOSITORY_DEFAULT_URL,
  REPOSITORY_CATALOG_PUBLISHED: false,
  GOOGLE_DRIVE_ENABLED: false,
  GOOGLE_CLIENT_ID: '',
  GOOGLE_API_KEY: '',
  GOOGLE_APP_ID: '',
  TEMPLATE: TEMPLATE_DEFAULT_ID,
  TEMPLATE_PRIMARY_COLOR: '',
  TEMPLATE_RADIUS: TEMPLATE_INHERIT,
  TEMPLATE_FONT_SANS: TEMPLATE_INHERIT,
  logoSmallFile: [],
  logoLargeFile: [],
  logoSmallDarkFile: [],
  logoLargeDarkFile: [],
  loginBackgroundFile: [],
}

/**
 * The form fields, so `applyHTTPErrorToForm` knows what a field is. The
 * `*File`s stay out: they are frontend uploads and do not exist in the payload.
 */
export const SETTING_FORM_FIELDS = [
  'SYSTEM_NAME',
  'SYSTEM_DESCRIPTION',
  'LOCALE',
  'STORAGE_DRIVER',
  'STORAGE_ENDPOINT',
  'STORAGE_REGION',
  'STORAGE_BUCKET',
  'STORAGE_ACCESS_KEY',
  'STORAGE_SECRET_KEY',
  'LOGO_SMALL_URL',
  'LOGO_LARGE_URL',
  'LOGO_SMALL_DARK_URL',
  'LOGO_LARGE_DARK_URL',
  'LOGIN_BACKGROUND_URL',
  'FILE_UPLOAD_MAX_SIZE',
  'FILE_UPLOAD_MAX_FILES_PER_UPLOAD',
  'FILE_UPLOAD_ACCEPTED',
  'PAGINATION_PER_PAGE',
  'MODEL_CLONE_TABLES',
  'EMAIL_PROVIDER_HOST',
  'EMAIL_PROVIDER_PORT',
  'EMAIL_PROVIDER_USER',
  'EMAIL_PROVIDER_PASSWORD',
  'EMAIL_PROVIDER_FROM',
  'OPENAI_API_KEY',
  'AI_ASSISTANT_ENABLED',
  'CHAT_HISTORY_ENABLED',
  'AUDIT_LOG_ACTIONS',
  'MCP_SERVER_URL',
  'MCP_SERVER_TOKEN',
  'MCP_LOWCODE_API_URL',
  'OPENAI_MODEL',
  'AI_LLM_PROVIDER',
  'LLM_API_KEY',
  'LLM_MODEL',
  'LLM_BASE_URL',
  'REPOSITORY_ENABLED',
  'REPOSITORY_URL',
  'REPOSITORY_CATALOG_PUBLISHED',
  'GOOGLE_DRIVE_ENABLED',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_API_KEY',
  'GOOGLE_APP_ID',
  'TEMPLATE',
  'TEMPLATE_PRIMARY_COLOR',
  'TEMPLATE_RADIUS',
  'TEMPLATE_FONT_SANS',
] as const

/**
 * What every card gets.
 *
 * A single type, not one per combination: each card destructures what it uses and
 * ignores the rest. Each card's UI state — show/hide secret, the
 * `useWatch` of its own field — is born inside it, because no other needs it.
 */
export type SettingsCardProps = {
  readonly form: UseFormReturn<SettingUpdateFormValues>
  readonly isDisabled: boolean
  readonly settingData: AdministratorSettingShowResponse | null
  /** The Salvar/Cancelar of the card in edit mode, in its footer. */
  readonly footer?: React.ReactNode
}

export type SettingFormField = keyof SettingUpdateFormValues

/**
 * The editable cards. "Banco das tabelas de dados" stays out: it is read
 * only, picked in the wizard.
 */
export type SettingsCardId =
  | 'system-name'
  | 'language'
  | 'paging'
  | 'clone-template'
  | 'logos'
  | 'login-background'
  | 'template'
  | 'storage'
  | 'upload'
  | 'ai-assistant'
  | 'repository'
  | 'google-drive'
  | 'email'
  | 'audit-log'

/**
 * The fields of each card: it is what the card Salvar validates. The other
 * cards' fields go in the payload with the saved value, because only one card edits
 * at a time and the form is reloaded from the Setting when opening the edit.
 */
export const SETTINGS_CARD_FIELDS: Record<
  SettingsCardId,
  ReadonlyArray<SettingFormField>
> = {
  'system-name': ['SYSTEM_NAME', 'SYSTEM_DESCRIPTION'],
  language: ['LOCALE'],
  paging: ['PAGINATION_PER_PAGE'],
  'clone-template': ['MODEL_CLONE_TABLES'],
  logos: [
    'LOGO_SMALL_URL',
    'LOGO_LARGE_URL',
    'LOGO_SMALL_DARK_URL',
    'LOGO_LARGE_DARK_URL',
    'logoSmallFile',
    'logoLargeFile',
    'logoSmallDarkFile',
    'logoLargeDarkFile',
  ],
  'login-background': ['LOGIN_BACKGROUND_URL', 'loginBackgroundFile'],
  template: [
    'TEMPLATE',
    'TEMPLATE_PRIMARY_COLOR',
    'TEMPLATE_RADIUS',
    'TEMPLATE_FONT_SANS',
  ],
  storage: [
    'STORAGE_DRIVER',
    'STORAGE_ENDPOINT',
    'STORAGE_REGION',
    'STORAGE_BUCKET',
    'STORAGE_ACCESS_KEY',
    'STORAGE_SECRET_KEY',
  ],
  upload: [
    'FILE_UPLOAD_MAX_SIZE',
    'FILE_UPLOAD_MAX_FILES_PER_UPLOAD',
    'FILE_UPLOAD_ACCEPTED',
  ],
  'ai-assistant': [
    'AI_ASSISTANT_ENABLED',
    'CHAT_HISTORY_ENABLED',
    'AI_LLM_PROVIDER',
    'LLM_API_KEY',
    'LLM_MODEL',
    'LLM_BASE_URL',
    'OPENAI_API_KEY',
    'OPENAI_MODEL',
    'MCP_SERVER_URL',
    'MCP_SERVER_TOKEN',
    'MCP_LOWCODE_API_URL',
  ],
  repository: [
    'REPOSITORY_ENABLED',
    'REPOSITORY_URL',
    'REPOSITORY_CATALOG_PUBLISHED',
  ],
  'google-drive': [
    'GOOGLE_DRIVE_ENABLED',
    'GOOGLE_CLIENT_ID',
    'GOOGLE_API_KEY',
    'GOOGLE_APP_ID',
  ],
  email: [
    'EMAIL_PROVIDER_HOST',
    'EMAIL_PROVIDER_PORT',
    'EMAIL_PROVIDER_USER',
    'EMAIL_PROVIDER_PASSWORD',
    'EMAIL_PROVIDER_FROM',
  ],
  'audit-log': ['AUDIT_LOG_ACTIONS'],
}
