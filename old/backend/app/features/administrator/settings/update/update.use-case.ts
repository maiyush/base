import { TEMPLATE_DEFAULT_ID, left, right } from '@lowcodejs/shared'
import type {
  Either,
  Setting as SettingRecord,
  Merge,
  SettingPatch,
  SettingView,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import type { WithActor } from '#core/validator'
import type { SettingEndpointKey } from '#domain/setting/setting.entity'
import { Setting } from '#domain/setting/setting.entity'
import { Template } from '#domain/template/template.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  settingConfigureException,
  settingMasterOnlyException,
  settingSecretResendException,
  settingTemplateAdjustmentException,
  settingTemplateInstallationOnlyException,
  settingTemplateUnknownException,
} from '#features/administrator/settings/_shared.setting-refusal'
import { SettingPresenter } from '#features/administrator/settings/settings.presenter'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import LlmConfigService from '#services/llm-config/llm-config.service'
import SettingService from '#services/setting/setting.service'
import { StorageContract } from '#services/storage/storage.contract'
import { TemplateContract } from '#services/template/template.contract'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

type Response = Either<HTTPException, Partial<SettingView>>

type Payload = Readonly<Merge<SettingPatch, WithActor>>

const ENDPOINT_KEYS: ReadonlyArray<SettingEndpointKey> = [
  'STORAGE_ENDPOINT',
  'EMAIL_PROVIDER_HOST',
  'MCP_SERVER_URL',
  'LLM_BASE_URL',
]

const STORAGE_KEYS: ReadonlyArray<keyof SettingRecord> = [
  'STORAGE_DRIVER',
  'STORAGE_ENDPOINT',
  'STORAGE_REGION',
  'STORAGE_BUCKET',
  'STORAGE_ACCESS_KEY',
  'STORAGE_SECRET_KEY',
]

@Service()
export default class AdministratorSettingUpdateUseCase {
  constructor(
    private readonly storageService: StorageContract,
    private readonly setting: SettingService,
    private readonly llmConfig: LlmConfigService,
    private readonly users: UserRepository,
    private readonly authority: UserGroupAuthorityService,
    private readonly templates: TemplateContract,
    private readonly i18n: I18nService,
  ) {}

  private async isMasterActor(payload: Payload): Promise<boolean> {
    const actor = await this.users.findActiveView(payload.actor.id)
    return this.authority.isMaster(actor)
  }

  private async guard(
    t: Translate,
    payload: Payload,
    setting: Setting,
  ): Promise<HTTPException | null> {
    // Which keys are master-only is the Setting's rule; whether the actor is
    // the MASTER is asked only when the patch touches one of them.
    const masterOnly = setting.masterOnlyChange(payload)
    if (masterOnly && !(await this.isMasterActor(payload)))
      return settingMasterOnlyException(t, masterOnly)

    // It holds for the first address too: empty is the provider's default
    // target, and storing an address diverts the already stored secret to it.
    for (const endpoint of ENDPOINT_KEYS) {
      const secret = setting.secretToResend(
        endpoint,
        payload[endpoint],
        payload,
      )
      if (secret) return settingSecretResendException(t, secret)
    }

    return null
  }

  /**
   * The change of template and of the fine adjustments. The template has to
   * exist on disk, and the adjustments are those of the template that will be
   * active: switching template clears the previous one's, which do not apply
   * to the new one.
   */
  private async theme(
    t: Translate,
    payload: SettingPatch,
    installation: SettingRecord | null,
  ): Promise<HTTPException | null> {
    if (!Object.keys(payload).some((key) => Setting.isInstallationTheme(key)))
      return null

    if (TenantScope.currentWorkspaceId())
      return settingTemplateInstallationOnlyException(t)

    const stored = installation?.TEMPLATE ?? TEMPLATE_DEFAULT_ID
    const id = payload.TEMPLATE ?? stored
    const entry = await this.templates.find(id)
    if (!entry) return settingTemplateUnknownException(t)

    if (id !== stored) {
      payload.TEMPLATE_PRIMARY_COLOR = payload.TEMPLATE_PRIMARY_COLOR ?? null
      payload.TEMPLATE_RADIUS = payload.TEMPLATE_RADIUS ?? null
      payload.TEMPLATE_FONT_SANS = payload.TEMPLATE_FONT_SANS ?? null
    }

    const adjusted = Template.adjust(entry.manifest, {
      TEMPLATE_PRIMARY_COLOR: payload.TEMPLATE_PRIMARY_COLOR,
      TEMPLATE_RADIUS: payload.TEMPLATE_RADIUS,
      TEMPLATE_FONT_SANS: payload.TEMPLATE_FONT_SANS,
    })
    if (adjusted.isLeft())
      return settingTemplateAdjustmentException(t, adjusted.value)

    return null
  }

  async execute({ actor, ...patch }: Payload): Promise<Response> {
    const t = this.i18n.translator(actor.locale)
    try {
      // The theme belongs to the installation: what the form sends back
      // unchanged is not an edit of it.
      const installation = await this.setting.instance()
      const payload = Setting.withoutUnchangedTheme(patch, installation)
      // The configuration of the **current plane**, as stored before the edit.
      const previous = await this.setting.current()
      const setting = Setting.restore(previous)

      const denied = await this.guard(t, { ...payload, actor }, setting)
      if (denied) return left(denied)

      const badTheme = await this.theme(t, payload, installation)
      if (badTheme) return left(badTheme)

      if (payload.MODEL_CLONE_TABLES) {
        payload.MODEL_CLONE_TABLES = Setting.cloneTables(
          payload.MODEL_CLONE_TABLES,
        )
      }

      const normalized = this.llmConfig.prepareForSave({ ...payload })

      // The resulting configuration has to work; what is written drops the
      // installation-only keys (`SETUP_*`, `MIGRATION_*`, the immutable
      // `DATA_*`) and the blank secrets.
      const configured = setting.configure(normalized)
      if (configured.isLeft())
        return left(settingConfigureException(t, configured.value))

      const updated = await this.setting.updateCurrent(configured.value)

      // Unconditional: the `if (driver === 's3')` guard read the **payload**
      // while the facade reads the already stored Setting (two sources of truth), and
      // switching to `local` never provisioned `_storage/`.
      // A storage that does not come up goes back to what it was and the response is 422: stored, an
      // invalid S3 brought down every upload of the installation (FE-010).
      try {
        await this.storageService.ensureReady()
      } catch (error) {
        logger.error(
          { err: error },
          '[administrator/settings > update][storage][error]',
        )
        const restore: SettingPatch = {}
        for (const key of STORAGE_KEYS) {
          Object.assign(restore, { [key]: previous[key] ?? null })
        }
        await this.setting.updateCurrent(Setting.editable(restore))
        return left(
          HTTPException.UnprocessableEntity(
            t('setting.storage_not_ready'),
            'STORAGE_NOT_READY',
            { STORAGE_ENDPOINT: t('setting.field_error_storage_unreachable') },
          ),
        )
      }

      // The `PUT` body feeds the same form as the `GET` and follows the same
      // allowlist of whoever administers: a credential is write-only, and the raw
      // document (`_id`, plane, markers, a credential that comes later) does not come out.
      const published = SettingPresenter.forManager({
        ...updated,
        ...this.llmConfig.projectFields(updated),
      })

      return right({
        ...published,
        SECRETS_CONFIGURED: SettingPresenter.secretsConfigured(updated),
        FILE_UPLOAD_ACCEPTED: updated.FILE_UPLOAD_ACCEPTED?.split(';') ?? [],
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/settings > update][error]')
      return left(
        HTTPException.InternalServerError(
          t('setting.settings_update_error'),
          'ADMINISTRATOR_SETTING_UPDATE_ERROR',
        ),
      )
    }
  }
}
