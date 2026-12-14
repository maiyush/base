/**
 * What an extension of the catalog refuses, as domain facts: no HTTP status,
 * no screen text. Each question returns only its own facts, so each action
 * translates (and documents) only what it can answer (`domain.md` §2).
 */
export type ExtensionTableScopeError = {
  readonly code: 'EXTENSION_NOT_A_PLUGIN'
}

export type ExtensionBulkSettingsError =
  | { readonly code: 'EXTENSION_NOT_A_PLUGIN' }
  | { readonly code: 'EXTENSION_NOT_A_ROW_GUARD' }

export type ExtensionError =
  ExtensionTableScopeError | ExtensionBulkSettingsError
