import type { Translate } from '#core/i18n'
import type {
  ExtensionBulkSettingsError,
  ExtensionTableScopeError,
} from '#domain/extension/extension.errors'
import type {
  ExtensionScopeError,
  ExtensionSwitchError,
} from '#domain/extension-workspace-state/extension-workspace-state.errors'
import HTTPException from '#exceptions/http.exception'

/**
 * The extension facts as HTTP answers (`domain.md` §2). One function per
 * question, so a route documents only the refusals it can give: the
 * `openapi:generate` follows each call down to the function.
 */
export function extensionSwitchException(
  t: Translate,
  error: ExtensionSwitchError,
): HTTPException {
  const BY_CODE = {
    EXTENSION_UNAVAILABLE: (): HTTPException =>
      HTTPException.BadRequest(
        t('extension.unavailable'),
        'EXTENSION_UNAVAILABLE',
      ),
    EXTENSION_HAS_TABLE_BINDING: (): HTTPException =>
      HTTPException.Conflict(
        t('extension.has_table_binding'),
        'EXTENSION_HAS_TABLE_BINDING',
      ),
  } satisfies Record<ExtensionSwitchError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function extensionTableScopeException(
  t: Translate,
  error: ExtensionTableScopeError,
): HTTPException {
  const BY_CODE = {
    EXTENSION_NOT_A_PLUGIN: (): HTTPException =>
      HTTPException.BadRequest(
        t('extension.table_scope_plugins_only'),
        'TABLE_SCOPE_NOT_APPLICABLE',
      ),
  } satisfies Record<ExtensionTableScopeError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function extensionScopeException(
  t: Translate,
  error: ExtensionScopeError,
): HTTPException {
  const BY_CODE = {
    TABLE_SCOPE_ALL_NOT_SUPPORTED: (): HTTPException =>
      HTTPException.BadRequest(
        t('extension.table_scope_all_not_supported'),
        'TABLE_SCOPE_ALL_NOT_SUPPORTED',
        { tableScope: t('extension.field_error_pick_tables') },
      ),
  } satisfies Record<ExtensionScopeError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function extensionBulkSettingsException(
  t: Translate,
  error: ExtensionBulkSettingsError,
): HTTPException {
  const BY_CODE = {
    EXTENSION_NOT_A_PLUGIN: (): HTTPException =>
      HTTPException.BadRequest(
        t('extension.table_settings_plugins_only'),
        'TABLE_SCOPE_NOT_APPLICABLE',
      ),
    EXTENSION_NOT_A_ROW_GUARD: (): HTTPException =>
      HTTPException.BadRequest(
        t('extension.bulk_settings_guard_only'),
        'TABLE_SCOPE_NOT_APPLICABLE',
      ),
  } satisfies Record<ExtensionBulkSettingsError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}
