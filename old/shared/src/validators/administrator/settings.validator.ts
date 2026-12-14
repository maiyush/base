import { AI_LLM_PROVIDER } from '../../enums/chat.js'
import { AUDIT_TOGGLEABLE_ACTIONS } from '../../enums/logger.js'
import { SETTING_TEST_TARGET } from '../../records/setting.js'
import {
  brandingUrl,
  locale,
  optionalText,
  requiredText,
  storageDriver,
  z,
  optionalField,
} from '../../validator.js'

/**
 * The input contract of the Settings screen, the same on both sides
 * (_standards/architecture.md §10). The screen has its own shape -- numbers
 * as `<input>` text, the file pickers -- and converts it into this
 * body on submission; the "Testar conexao" only the API validates: they
 * follow below, in this same file.
 */

/**
 * A configuration URL that may be cleared. Without requiring a TLD: the MCP and the local
 * LLM live at `http://mcp:3001` or `http://localhost:11434` (FE-022). What
 * blocks an internal destination is the SSRF guard at call time, not the format.
 */
function optionalUrl() {
  return httpUrl().nullable().optional()
}

/** `http(s)` URL, trimmed and bounded; the host needs no TLD. */
function httpUrl() {
  return z
    .string()
    .trim()
    .max(2048)
    .pipe(z.url({ protocol: /^https?$/ }))
}

export function settingUpdateBody() {
  return {
    SYSTEM_NAME: optionalField(requiredText(100)),
    SYSTEM_DESCRIPTION: optionalField(requiredText(200)),
    LOCALE: locale().optional(),
    STORAGE_DRIVER: storageDriver().optional(),
    STORAGE_ENDPOINT: z.string().trim().max(2048).optional(),
    STORAGE_REGION: z.string().trim().max(255).optional(),
    STORAGE_BUCKET: z.string().trim().max(255).optional(),
    STORAGE_ACCESS_KEY: z.string().trim().max(255).optional(),
    STORAGE_SECRET_KEY: z.string().trim().max(255).optional(),
    FILE_UPLOAD_MAX_SIZE: z.number().min(1).optional(),
    FILE_UPLOAD_ACCEPTED: optionalField(requiredText(2048)),
    FILE_UPLOAD_MAX_FILES_PER_UPLOAD: z.number().min(1).optional(),
    PAGINATION_PER_PAGE: z.number().min(1).optional(),
    MODEL_CLONE_TABLES: z.array(z.string().trim().max(255)).optional(),
    EMAIL_PROVIDER_HOST: optionalText(),
    EMAIL_PROVIDER_PORT: z.number().nullable().optional(),
    EMAIL_PROVIDER_USER: optionalText(),
    EMAIL_PROVIDER_PASSWORD: optionalText(),
    EMAIL_PROVIDER_FROM: optionalText(),
    OPENAI_API_KEY: optionalText(),
    AI_ASSISTANT_ENABLED: z.boolean().optional(),
    CHAT_HISTORY_ENABLED: z.boolean().optional(),
    AUDIT_LOG_ACTIONS: z.array(z.enum(AUDIT_TOGGLEABLE_ACTIONS)).optional(),
    MCP_SERVER_URL: optionalUrl(),
    MCP_SERVER_TOKEN: optionalText(),
    MCP_LOWCODE_API_URL: optionalUrl(),
    OPENAI_MODEL: optionalField(requiredText()),
    AI_LLM_PROVIDER: z.enum(AI_LLM_PROVIDER).optional(),
    LLM_API_KEY: optionalText(),
    LLM_MODEL: optionalField(requiredText()),
    LLM_BASE_URL: optionalUrl(),
    REPOSITORY_ENABLED: z.boolean().optional(),
    // `null` is discarded, as a missing key: the repository address has no "clear".
    REPOSITORY_URL: httpUrl()
      .nullish()
      .transform((value) => value ?? undefined)
      .optional(),
    REPOSITORY_CATALOG_PUBLISHED: z.boolean().optional(),
    GOOGLE_DRIVE_ENABLED: z.boolean().optional(),
    GOOGLE_CLIENT_ID: optionalText(255),
    GOOGLE_API_KEY: optionalText(255),
    GOOGLE_APP_ID: optionalText(64),
    TEMPLATE: z
      .string()
      .trim()
      .max(64)
      .regex(/^[a-z0-9][a-z0-9_-]*$/)
      .optional(),
    TEMPLATE_PRIMARY_COLOR: optionalText(16),
    TEMPLATE_RADIUS: optionalText(16),
    TEMPLATE_FONT_SANS: optionalText(64),
    LOGO_SMALL_URL: brandingUrl().optional(),
    LOGO_LARGE_URL: brandingUrl().optional(),
    LOGO_SMALL_DARK_URL: brandingUrl().optional(),
    LOGO_LARGE_DARK_URL: brandingUrl().optional(),
    LOGIN_BACKGROUND_URL: brandingUrl().optional(),
  }
}

export const AdministratorSettingUpdateValidator = z.object(settingUpdateBody())

/**
 * Entry of the `settings` slice. Saving the Settings is the same body on
 * both sides: the schemas above.
 * Here stays the "Testar conexao", which only the API validates.
 */

/** The schema pieces of administrator/settings: Zod factories its validators share. */
export class AdministratorSettingsSchemas {
  /** Which connection the Settings "Testar conexao" checks. */
  static readonly settingTestConnectionBody = () => {
    return {
      target: z.enum(SETTING_TEST_TARGET),
    }
  }

  /**
   * S3 "Testar conexão" with what is in the form. An omitted credential
   * uses the stored one (the form never receives it back).
   */
  static readonly settingTestStorageBody = () => {
    return {
      STORAGE_ENDPOINT: optionalText(2048),
      STORAGE_REGION: optionalText(),
      STORAGE_BUCKET: requiredText(),
      STORAGE_ACCESS_KEY: optionalText(),
      STORAGE_SECRET_KEY: optionalText(),
    }
  }

  /** SMTP "Testar conexão"; an omitted password uses the stored one. */
  static readonly settingTestEmailBody = () => {
    return {
      EMAIL_PROVIDER_HOST: requiredText(),
      EMAIL_PROVIDER_PORT: z.number().min(1).max(65535),
      EMAIL_PROVIDER_USER: requiredText(),
      EMAIL_PROVIDER_PASSWORD: optionalText(),
    }
  }
}

export type AdministratorSettingTestConnectionPayload = z.infer<
  typeof AdministratorSettingTestConnectionValidator
>
export type AdministratorSettingTestStoragePayload = z.infer<
  typeof AdministratorSettingTestStorageValidator
>
export type AdministratorSettingTestEmailPayload = z.infer<
  typeof AdministratorSettingTestEmailValidator
>

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const AdministratorSettingTestConnectionValidator = z.object(
  AdministratorSettingsSchemas.settingTestConnectionBody(),
)

export const AdministratorSettingTestEmailValidator = z.object(
  AdministratorSettingsSchemas.settingTestEmailBody(),
)

export const AdministratorSettingTestStorageValidator = z.object(
  AdministratorSettingsSchemas.settingTestStorageBody(),
)

export type AdministratorSettingUpdatePayload = z.input<
  typeof AdministratorSettingUpdateValidator
>
