import type { SetupStep } from '@lowcodejs/shared'

/**
 * What a Setting refuses, as domain facts: no HTTP status, no screen text.
 * Each transition returns only its own facts, so each action translates (and
 * documents) only what it can answer (`domain.md` §2).
 */
export type SetupStepError =
  | { readonly code: 'SETUP_ALREADY_COMPLETED' }
  | { readonly code: 'SETUP_WRONG_STEP'; readonly expected: SetupStep }

/** The data-table database is chosen once (`DATA_` prefix, decision #7). */
export type DataDriverChoiceError = {
  readonly code: 'DATA_DRIVER_ALREADY_CHOSEN'
}

/** The resulting configuration lacks what its storage or SMTP needs. */
export type SettingConfigureError =
  | {
      readonly code: 'SETTING_STORAGE_INCOMPLETE'
      readonly fields: ReadonlyArray<string>
    }
  | {
      readonly code: 'SETTING_EMAIL_INCOMPLETE'
      readonly fields: ReadonlyArray<string>
    }

/** The patch changes an area only the installation MASTER changes. */
export type SettingMasterOnlyError =
  | { readonly code: 'SETTING_STORAGE_MASTER_ONLY' }
  | { readonly code: 'SETTING_MCP_API_MASTER_ONLY' }
  | { readonly code: 'SETTING_CATALOG_MASTER_ONLY' }
  | { readonly code: 'SETTING_TEMPLATE_MASTER_ONLY' }

export type SettingError =
  | SetupStepError
  | DataDriverChoiceError
  | SettingConfigureError
  | SettingMasterOnlyError
