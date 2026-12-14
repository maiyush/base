import { DATA_DRIVER } from '../../enums/data-driver.js'
import type { AuditToggleableAction } from '../../records/logger.js'
import type { SettingSecretField } from '../../records/setting.js'
import { z } from '../../validator.js'
import { WorkspaceTableShowResponse } from '../workspace/tables.response.js'

/**
 * `GET /setting`. The keys marked optional only reach whoever has
 * MANAGE_SETTINGS; the secrets themselves never travel, only whether they are set.
 */
export const AdministratorSettingShowResponse = z.object({
  SYSTEM_NAME: z.string(),
  SYSTEM_DESCRIPTION: z.string(),
  LOCALE: z.string(),
  STORAGE_DRIVER: z.enum(['local', 's3']),
  STORAGE_ENDPOINT: z.string().optional(),
  STORAGE_REGION: z.string().optional(),
  STORAGE_BUCKET: z.string().optional(),
  LOGO_SMALL_URL: z.string().nullable(),
  LOGO_LARGE_URL: z.string().nullable(),
  LOGO_SMALL_DARK_URL: z.string().nullable(),
  LOGO_LARGE_DARK_URL: z.string().nullable(),
  LOGIN_BACKGROUND_URL: z.string().nullable(),
  FILE_UPLOAD_MAX_SIZE: z.number(),
  FILE_UPLOAD_MAX_FILES_PER_UPLOAD: z.number(),
  FILE_UPLOAD_ACCEPTED: z.array(z.string()),
  PAGINATION_PER_PAGE: z.number(),
  MODEL_CLONE_TABLES: z.array(WorkspaceTableShowResponse),
  EMAIL_PROVIDER_HOST: z.string().nullable(),
  EMAIL_PROVIDER_PORT: z.number().nullable(),
  EMAIL_PROVIDER_USER: z.string().nullable(),
  EMAIL_PROVIDER_FROM: z.string().nullable(),
  AI_ASSISTANT_ENABLED: z.boolean(),
  CHAT_HISTORY_ENABLED: z.boolean(),
  /** Only the toggleable actions: AI is not a user action and does not go into /settings. */
  AUDIT_LOG_ACTIONS: z.array(z.custom<AuditToggleableAction>()),
  MCP_SERVER_URL: z.string().nullable(),
  MCP_LOWCODE_API_URL: z.string().nullable(),
  OPENAI_MODEL: z.string(),
  AI_LLM_PROVIDER: z.string(),
  LLM_MODEL: z.string(),
  LLM_BASE_URL: z.string().nullable(),
  REPOSITORY_ENABLED: z.boolean(),
  REPOSITORY_URL: z.string(),
  /** Installation theme and fine adjustments. */
  TEMPLATE: z.string().optional(),
  TEMPLATE_PRIMARY_COLOR: z.string().nullable().optional(),
  TEMPLATE_RADIUS: z.string().nullable().optional(),
  TEMPLATE_FONT_SANS: z.string().nullable().optional(),
  /** Publishes the anonymous catalog; only applies on the default workspace (F7-08). */
  REPOSITORY_CATALOG_PUBLISHED: z.boolean().optional(),
  /** Google Drive integration (Insert menu). */
  GOOGLE_DRIVE_ENABLED: z.boolean().optional(),
  GOOGLE_CLIENT_ID: z.string().nullable().optional(),
  GOOGLE_API_KEY: z.string().nullable().optional(),
  GOOGLE_APP_ID: z.string().nullable().optional(),
  SETUP_COMPLETED: z.boolean(),
  SETUP_CURRENT_STEP: z.string().nullable(),
  /** The data tables database, chosen once in the wizard; `null` before that step. */
  DATA_DRIVER: z.enum(DATA_DRIVER).nullable().optional(),
  /** Which credentials have a stored value. */
  SECRETS_CONFIGURED: z
    .custom<Record<SettingSecretField, boolean>>()
    .optional(),
})
export type AdministratorSettingShowResponse = z.infer<
  typeof AdministratorSettingShowResponse
>
