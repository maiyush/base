/**
 * The Setting document: branding, upload, SMTP, AI and storage.
 *
 * A record type used by both sides (`architecture.md` §9).
 */

import type { ValueOf } from './common.js'
import type { Merge } from '../merge.js'
import type { AuditToggleableAction } from './logger.js'
import type { TStorageLocation } from './storage.js'
import type { Table } from './table.js'
import type { AI_LLM_PROVIDER } from '../enums/chat.js'
import type { DataDriver } from '../enums/data-driver.js'
import type { Locale } from '../enums/locale.js'

/**
 * The installation that publishes the apps catalog of the `core/repository` module. It is a
 * configuration default, not a dependency: the code works with an
 * empty address, pointing to an internal repository or to itself.
 *
 * It is the address of the central installation's **API**, and not the site's: the catalog is
 * read server to server at `GET <url>/tables/apps/rows/paginated`.
 * Pointing to the site (`net.lowcodejs.org`) falls into the frontend SSR, which
 * answers 500 for that route.
 */
export const REPOSITORY_DEFAULT_URL = 'https://api.net.lowcodejs.org'

/** Factory brand: the system name and description before someone changes them. */
export const SETTING_BRAND_DEFAULTS = {
  SYSTEM_NAME: 'LowCodeJs',
  SYSTEM_DESCRIPTION: 'Plataforma Oficial',
} as const
/** What the Settings "Testar conexao" checks. */
export const SETTING_TEST_TARGET = {
  STORAGE: 'storage',
  EMAIL: 'email',
} as const

export type SettingTestTarget = ValueOf<typeof SETTING_TEST_TARGET>

/** The order of the Setup Wizard steps. `database` comes before any table exists. */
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

export type SetupStep = (typeof SETUP_STEPS)[number]

export type Setting = {
  SYSTEM_NAME: string
  SYSTEM_DESCRIPTION: string
  LOCALE: Locale
  /** The storage driver uses the same values as `STORAGE_LOCATION`. */
  STORAGE_DRIVER: TStorageLocation
  STORAGE_ENDPOINT?: string
  STORAGE_REGION?: string
  STORAGE_BUCKET?: string
  STORAGE_ACCESS_KEY?: string
  STORAGE_SECRET_KEY?: string
  FILE_UPLOAD_MAX_SIZE: number
  FILE_UPLOAD_ACCEPTED: string
  FILE_UPLOAD_MAX_FILES_PER_UPLOAD: number
  PAGINATION_PER_PAGE: number
  // Refs of the cloning tables. They are ids (string) when not populated, as
  // they arrive in the update payload and as the test double keeps them, and Table after the
  // store's `hydrate()` on read.
  MODEL_CLONE_TABLES: Array<string | Table>
  LOGO_SMALL_URL?: string | null
  LOGO_LARGE_URL?: string | null
  LOGO_SMALL_DARK_URL?: string | null
  LOGO_LARGE_DARK_URL?: string | null
  LOGIN_BACKGROUND_URL?: string | null
  EMAIL_PROVIDER_HOST: string | null
  EMAIL_PROVIDER_PORT: number | null
  EMAIL_PROVIDER_USER: string | null
  EMAIL_PROVIDER_PASSWORD: string | null
  EMAIL_PROVIDER_FROM: string | null
  OPENAI_API_KEY: string | null
  AI_ASSISTANT_ENABLED: boolean
  CHAT_HISTORY_ENABLED: boolean
  /** Actions that go into the history. See `AUDIT_TOGGLEABLE_ACTIONS`. */
  AUDIT_LOG_ACTIONS: Array<AuditToggleableAction>
  MCP_SERVER_URL: string | null
  MCP_SERVER_TOKEN: string | null
  /** The LowCodeJS API URL sent to the MCP in the X-Lowcode-Api-Url header. */
  MCP_LOWCODE_API_URL: string | null
  OPENAI_MODEL: string
  /** The AI assistant's active provider. */
  AI_LLM_PROVIDER: ValueOf<typeof AI_LLM_PROVIDER>
  /** The provider's API key (except Ollama). */
  LLM_API_KEY: string | null
  /** Model ID at the selected provider. */
  LLM_MODEL: string
  /** Base URL for Ollama or a custom endpoint. */
  LLM_BASE_URL: string | null
  /** Turns on the `core/repository` module (apps catalog) in this workspace. */
  REPOSITORY_ENABLED: boolean
  /** The installation that publishes the apps catalog. See `REPOSITORY_DEFAULT_URL`. */
  REPOSITORY_URL: string
  /**
   * Active template of the administrative area (`templates/<id>/`). Only on
   * the installation: the theme holds for the whole platform, login included.
   */
  TEMPLATE: string
  /** Fine adjustments over the active template; `null` = what the theme defines. */
  TEMPLATE_PRIMARY_COLOR: string | null
  TEMPLATE_RADIUS: string | null
  TEMPLATE_FONT_SANS: string | null
  /**
   * Publishes this installation's apps catalog at `GET /e/core/repository/catalog`,
   * an anonymous route. Off by default: only the central installation turns it on, and only the
   * MASTER (F7-08). Read from the default workspace's Setting.
   */
  REPOSITORY_CATALOG_PUBLISHED: boolean
  /** Turns on the Google Drive integration (Insert menu, import wizard). */
  GOOGLE_DRIVE_ENABLED: boolean
  /**
   * OAuth client (type "Web application") of the instance's Google Cloud project. Public by nature:
   * the browser needs it to ask for the token (Google Identity Services).
   */
  GOOGLE_CLIENT_ID: string | null
  /**
   * Browser key of the Google Picker. It travels to the browser, so it is not a secret: what
   * protects it is the HTTP referrer restriction set in the Google Cloud console.
   */
  GOOGLE_API_KEY: string | null
  /** Number of the Google Cloud project (the Picker's `setAppId`). */
  GOOGLE_APP_ID: string | null
  // `null` = instance document (Setup Wizard state + migration
  // markers). Filled = that workspace's configuration. See
  // `services/setting/`.
  workspace: string | null
  /**
   * Only in the instance document. `null` until the wizard's `database` step;
   * afterwards, immutable (the `DATA_` prefix is dropped by `Setting.editable`).
   */
  DATA_DRIVER: DataDriver | null
  SETUP_COMPLETED: boolean
  SETUP_CURRENT_STEP: SetupStep | null
  MIGRATION_DUAL_CONNECTION_AT: Date | null
  MIGRATION_DUAL_CONNECTION_DROPPED_AT: Date | null
  MIGRATION_STORAGE_LOCATION_AT: Date | null
  STORAGE_MIGRATION_LAST_RUN_AT: Date | null
  MIGRATION_RELATIONSHIP_LIFT_OUT_AT: Date | null
  MIGRATION_RELATIONSHIP_EMBEDDED_TO_LINKS_AT: Date | null
  MIGRATION_RELATIONSHIP_ENDPOINT_FLAGS_AT: Date | null
}

/**
 * The document's credentials. They come in through `PUT`, never come back through `GET`: the
 * real value prefilled the Settings form and was serialized into the
 * SSR HTML, from where any XSS in an admin session harvested it. The screen only
 * needs to know whether there is a written value, and that is what `SECRETS_CONFIGURED` says.
 */
export const SETTING_SECRET_FIELDS = [
  'STORAGE_ACCESS_KEY',
  'STORAGE_SECRET_KEY',
  'EMAIL_PROVIDER_PASSWORD',
  'MCP_SERVER_TOKEN',
  'LLM_API_KEY',
  'OPENAI_API_KEY',
] as const

export type SettingSecretField = (typeof SETTING_SECRET_FIELDS)[number]

/**
 * The Setting read returns `MODEL_CLONE_TABLES` populated (the route resolves the
 * ids into `{_id, name, slug, description}`), while the write sends only the ids.
 */
export type SettingView = Merge<
  Omit<
    Setting,
    'MODEL_CLONE_TABLES' | 'FILE_UPLOAD_ACCEPTED' | SettingSecretField
  >,
  {
    // The database keeps `jpg;png;pdf`; the route returns the list already split.
    FILE_UPLOAD_ACCEPTED: Array<string>
    MODEL_CLONE_TABLES: Array<
      string | Pick<Table, '_id' | 'name' | 'slug' | 'description'>
    >
    /** Which credentials have a written value. Only for whoever has MANAGE_SETTINGS. */
    SECRETS_CONFIGURED: Record<SettingSecretField, boolean>
  }
>

/**
 * Patch of the Setting singleton. `MODEL_CLONE_TABLES` comes in as a list of ids
 * (the document keeps a ref; the read returns it populated).
 */
export type SettingPatch = Partial<
  Merge<Omit<Setting, 'MODEL_CLONE_TABLES'>, { MODEL_CLONE_TABLES?: string[] }>
>
