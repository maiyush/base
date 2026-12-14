import type {
  Setting,
  SettingSecretField,
  SettingView,
} from '@lowcodejs/shared'

/**
 * The body of `GET /setting`, field by field.
 *
 * It was `...setting` plus a denylist of seven keys. An open spread with a denylist
 * errs on the wrong side: a new field in the document is born published, and whoever
 * adds the column does not go through here. They are two lists because the route is
 * auth-only on purpose -- it feeds the sidebar, pagination and upload of any
 * account -- but the S3 endpoint, the SMTP host and the MCP URL are no business of
 * whoever only needs to know the upload limit.
 */
const AUTHENTICATED_FIELDS = [
  'SYSTEM_NAME',
  'SYSTEM_DESCRIPTION',
  'LOCALE',
  'STORAGE_DRIVER',
  'FILE_UPLOAD_MAX_SIZE',
  'FILE_UPLOAD_ACCEPTED',
  'FILE_UPLOAD_MAX_FILES_PER_UPLOAD',
  'PAGINATION_PER_PAGE',
  'MODEL_CLONE_TABLES',
  'LOGO_SMALL_URL',
  'LOGO_LARGE_URL',
  'LOGO_SMALL_DARK_URL',
  'LOGO_LARGE_DARK_URL',
  'LOGIN_BACKGROUND_URL',
  'AI_ASSISTANT_ENABLED',
  'CHAT_HISTORY_ENABLED',
  // List of auditable actions: feeds the `/logs` filter, which is guarded by
  // MANAGE_LOGGER and not by MANAGE_SETTINGS.
  'AUDIT_LOG_ACTIONS',
  'AI_LLM_PROVIDER',
  'LLM_MODEL',
  'OPENAI_MODEL',
  'REPOSITORY_ENABLED',
  // Public Google Drive configuration: the Picker runs in the browser of any account that
  // inserts a row, so the three keys come with the authenticated tier (the API key is
  // restricted by referrer in the Google console; it is not a secret).
  'GOOGLE_DRIVE_ENABLED',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_API_KEY',
  'GOOGLE_APP_ID',
  'SETUP_COMPLETED',
  'SETUP_CURRENT_STEP',
] as const satisfies ReadonlyArray<keyof Setting>

/**
 * Environment infrastructure: it is not a secret, but it describes where the
 * installation talks to. Only for whoever administers the settings.
 */
const MANAGE_SETTINGS_FIELDS = [
  'STORAGE_ENDPOINT',
  'STORAGE_REGION',
  'STORAGE_BUCKET',
  'EMAIL_PROVIDER_HOST',
  'EMAIL_PROVIDER_PORT',
  'EMAIL_PROVIDER_USER',
  'EMAIL_PROVIDER_FROM',
  'MCP_SERVER_URL',
  'MCP_LOWCODE_API_URL',
  // The data tables database: shown, never edited (instance-only).
  'DATA_DRIVER',
  'LLM_BASE_URL',
  'REPOSITORY_URL',
  'REPOSITORY_CATALOG_PUBLISHED',
  // The theme holds for the whole installation: always read from its document.
  'TEMPLATE',
  'TEMPLATE_PRIMARY_COLOR',
  'TEMPLATE_RADIUS',
  'TEMPLATE_FONT_SANS',
] as const satisfies ReadonlyArray<keyof Setting>

/**
 * The Setting -> what the configuration screen may receive. A secret is
 * write-only: it comes in through the `PUT` and never goes back through the
 * `GET` (nor the `PUT` answer). The screen only needs to know whether one is
 * stored.
 */
export class SettingPresenter {
  /**
   * Whether each credential has a stored value. A literal, not a loop over
   * `SETTING_SECRET_FIELDS`: the total `Record` breaks the compilation when a
   * new credential arrives, with no cast.
   */
  static secretsConfigured(
    setting: Partial<Setting>,
  ): Record<SettingSecretField, boolean> {
    return {
      STORAGE_ACCESS_KEY: Boolean(setting.STORAGE_ACCESS_KEY?.trim()),
      STORAGE_SECRET_KEY: Boolean(setting.STORAGE_SECRET_KEY?.trim()),
      EMAIL_PROVIDER_PASSWORD: Boolean(setting.EMAIL_PROVIDER_PASSWORD?.trim()),
      MCP_SERVER_TOKEN: Boolean(setting.MCP_SERVER_TOKEN?.trim()),
      LLM_API_KEY: Boolean(setting.LLM_API_KEY?.trim()),
      OPENAI_API_KEY: Boolean(setting.OPENAI_API_KEY?.trim()),
    }
  }

  /**
   * Copies only the requested keys. `Object.entries` would lose the key/value pair, and
   * a loose index would bring `any` back. A key missing from the document comes out
   * `null`: the tier's contract is the whole list, and not only what was stored.
   */
  private static pick(
    source: Partial<Setting>,
    keys: ReadonlyArray<keyof Setting>,
  ): Partial<SettingView> {
    const picked: Partial<SettingView> = {}

    for (const key of keys) {
      Object.assign(picked, { [key]: source[key] ?? null })
    }

    return picked
  }

  /** The range of any authenticated account. */
  static forAuthenticated(source: Partial<Setting>): Partial<SettingView> {
    return SettingPresenter.pick(source, AUTHENTICATED_FIELDS)
  }

  /**
   * The tier of whoever administers the settings: the regular one plus the
   * infrastructure. It is the `GET` response for MASTER/`MANAGE_SETTINGS` and that of the
   * `PUT`, which only they reach.
   */
  static forManager(source: Partial<Setting>): Partial<SettingView> {
    return SettingPresenter.pick(source, [
      ...AUTHENTICATED_FIELDS,
      ...MANAGE_SETTINGS_FIELDS,
    ])
  }
}
