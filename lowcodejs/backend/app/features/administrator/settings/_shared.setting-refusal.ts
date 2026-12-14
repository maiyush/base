import type { SettingSecretField } from '@lowcodejs/shared'

import type { Translate } from '#core/i18n'
import type {
  SettingConfigureError,
  SettingMasterOnlyError,
} from '#domain/setting/setting.errors'
import type { TemplateAdjustmentError } from '#domain/template/template.errors'
import HTTPException from '#exceptions/http.exception'

/**
 * The Setting facts as HTTP answers (`domain.md` §2). One function per
 * question, so a route documents only the refusals it can give: the
 * `openapi:generate` follows each call down to the function.
 */
export function settingMasterOnlyException(
  t: Translate,
  error: SettingMasterOnlyError,
): HTTPException {
  const BY_CODE = {
    SETTING_STORAGE_MASTER_ONLY: (): HTTPException =>
      HTTPException.Forbidden(
        t('setting.storage_settings_master_only'),
        'STORAGE_SETTINGS_MASTER_ONLY',
      ),
    SETTING_MCP_API_MASTER_ONLY: (): HTTPException =>
      HTTPException.Forbidden(
        t('setting.mcp_api_url_master_only'),
        'MCP_API_URL_MASTER_ONLY',
      ),
    SETTING_CATALOG_MASTER_ONLY: (): HTTPException =>
      HTTPException.Forbidden(
        t('setting.catalog_master_only'),
        'REPOSITORY_CATALOG_MASTER_ONLY',
      ),
    SETTING_TEMPLATE_MASTER_ONLY: (): HTTPException =>
      HTTPException.Forbidden(
        t('setting.template_master_only'),
        'TEMPLATE_SETTINGS_MASTER_ONLY',
      ),
  } satisfies Record<SettingMasterOnlyError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/**
 * The rule is the configuration's, not the wizard's: `PUT /setting`
 * accepted an `s3` driver with empty endpoint, bucket and credential.
 */
export function settingConfigureException(
  t: Translate,
  error: SettingConfigureError,
): HTTPException {
  const BY_CODE = {
    SETTING_EMAIL_INCOMPLETE: (): HTTPException =>
      HTTPException.UnprocessableEntity(
        t('setting.email_settings_incomplete'),
        'VALIDATION_ERROR',
        Object.fromEntries(
          error.fields.map((key) => [
            key,
            'Obrigatório quando o servidor SMTP é informado',
          ]),
        ),
      ),
    SETTING_STORAGE_INCOMPLETE: (): HTTPException =>
      HTTPException.UnprocessableEntity(
        t('setting.storage_settings_incomplete'),
        'VALIDATION_ERROR',
        Object.fromEntries(
          error.fields.map((key) => [key, 'Obrigatório para o driver S3']),
        ),
      ),
  } satisfies Record<SettingConfigureError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/**
 * The address changed without the secret that goes to it
 * (`Setting.secretToResend`): the stored one would reach the new server.
 */
export function settingSecretResendException(
  t: Translate,
  secret: SettingSecretField,
): HTTPException {
  return HTTPException.UnprocessableEntity(
    t('setting.credential_required_on_endpoint_change'),
    'SECRET_REQUIRED_ON_ENDPOINT_CHANGE',
    { [secret]: t('setting.credential_required_on_endpoint_change') },
  )
}

/** The theme belongs to the installation: a workspace has none of its own. */
export function settingTemplateInstallationOnlyException(
  t: Translate,
): HTTPException {
  return HTTPException.Forbidden(
    t('setting.template_installation_only'),
    'TEMPLATE_INSTALLATION_ONLY',
  )
}

/** The template the patch names is not in the catalog. */
export function settingTemplateUnknownException(t: Translate): HTTPException {
  return HTTPException.UnprocessableEntity(
    t('setting.template_not_found'),
    'TEMPLATE_UNKNOWN',
    { TEMPLATE: t('setting.template_not_found') },
  )
}

/** An adjustment the template does not allow, or with a value it does not take. */
export function settingTemplateAdjustmentException(
  t: Translate,
  error: TemplateAdjustmentError,
): HTTPException {
  const BY_CODE = {
    TEMPLATE_ADJUSTMENT_NOT_ALLOWED: (): HTTPException =>
      HTTPException.UnprocessableEntity(
        t('setting.template_adjustment_not_allowed'),
        error.code,
        { [error.field]: t('setting.template_adjustment_not_allowed') },
      ),
    TEMPLATE_ADJUSTMENT_INVALID: (): HTTPException =>
      HTTPException.UnprocessableEntity(
        t('setting.template_adjustment_invalid'),
        error.code,
        { [error.field]: t('setting.template_adjustment_invalid') },
      ),
  } satisfies Record<TemplateAdjustmentError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}
