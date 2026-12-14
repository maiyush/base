import {
  left,
  right,
  LOCALE,
  AI_LLM_PROVIDER,
  AREA_CAPABILITY,
  AUDIT_LOG_ACTIONS_DEFAULT,
  BUILTIN_TABLE_TEMPLATES,
  REPOSITORY_DEFAULT_URL,
  SETTING_BRAND_DEFAULTS,
  TEMPLATE_DEFAULT_ID,
} from '@lowcodejs/shared'
import type { Either, Setting, Table, SettingView } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { SettingPresenter } from '#features/administrator/settings/settings.presenter'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import LlmConfigService from '#services/llm-config/llm-config.service'
import SettingService from '#services/setting/setting.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

type Response = Either<HTTPException, Partial<SettingView>>

/*
 * The credentials. They stay out of both lists of `SettingPresenter` on purpose: whoever needs them is
 * the storage driver, the e-mail sender and the assistant -- all on the server.
 *
 * A secret is **write-only**: it comes in through the `PUT`, never comes back through the `GET`. Before, the
 * real value came back to whoever has MANAGE_SETTINGS, the form pre-filled it
 * and the SSR serialized it into the page HTML; any XSS in an admin session
 * took the credentials of the whole installation. The screen does not need the value:
 * it needs to know whether there is one, and that is what `SECRETS_CONFIGURED` answers
 * (`SettingPresenter.secretsConfigured`).
 */

@Service()
export default class AdministratorSettingShowUseCase {
  constructor(
    private readonly llmConfig: LlmConfigService,
    private readonly setting: SettingService,
    private readonly users: UserRepository,
    private readonly userGroup: UserGroupAuthorityService,
    private readonly i18n: I18nService,
  ) {}

  /** The built-in templates, which the screen lists before the template tables. */
  private builtinTemplates(): Array<
    Pick<Table, '_id' | 'name' | 'slug' | 'description'>
  > {
    return BUILTIN_TABLE_TEMPLATES.map((template) => ({ ...template }))
  }

  /**
   * The field tier of the requester: MASTER or whoever has `MANAGE_SETTINGS` through the
   * group closure sees the infrastructure. A missing account falls into the regular tier.
   */
  private async canManageSettings(userId: string): Promise<boolean> {
    const user = await this.users.findActiveView(userId)
    const capabilities = await this.userGroup.resolveCapabilities(user)
    const isMaster = await this.userGroup.isMaster(user)

    return isMaster || capabilities.has(AREA_CAPABILITY.MANAGE_SETTINGS)
  }

  async execute(payload: WithActor): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    // Outside the `try` on purpose: a failure resolving the authority goes up to the
    // global error handler, as it went up when the account was resolved in the controller,
    // and does not become the 500 `ADMINISTRATOR_SETTING_SHOW_ERROR` of the document
    // read.
    const canManageSettings = await this.canManageSettings(payload.actor.id)

    try {
      const setting = await this.setting.current()

      if (!setting) {
        return right({
          SYSTEM_NAME: SETTING_BRAND_DEFAULTS.SYSTEM_NAME,
          SYSTEM_DESCRIPTION: SETTING_BRAND_DEFAULTS.SYSTEM_DESCRIPTION,
          LOCALE: LOCALE.PT_BR,
          STORAGE_DRIVER: 'local',
          FILE_UPLOAD_MAX_SIZE: 10485760,
          FILE_UPLOAD_ACCEPTED: ['jpg', 'jpeg', 'png', 'pdf'],
          FILE_UPLOAD_MAX_FILES_PER_UPLOAD: 10,
          PAGINATION_PER_PAGE: 20,
          LOGO_SMALL_URL: null,
          LOGO_LARGE_URL: null,
          LOGO_SMALL_DARK_URL: null,
          LOGO_LARGE_DARK_URL: null,
          LOGIN_BACKGROUND_URL: null,
          EMAIL_PROVIDER_HOST: null,
          EMAIL_PROVIDER_PORT: null,
          EMAIL_PROVIDER_USER: null,
          EMAIL_PROVIDER_FROM: null,
          AI_ASSISTANT_ENABLED: false,
          CHAT_HISTORY_ENABLED: false,
          AUDIT_LOG_ACTIONS: AUDIT_LOG_ACTIONS_DEFAULT,
          MCP_SERVER_URL: null,
          MCP_LOWCODE_API_URL: null,
          OPENAI_MODEL: 'gpt-4.1-nano',
          AI_LLM_PROVIDER: AI_LLM_PROVIDER.OPENAI,
          LLM_MODEL: 'gpt-4.1-nano',
          LLM_BASE_URL: null,
          REPOSITORY_ENABLED: true,
          REPOSITORY_URL: REPOSITORY_DEFAULT_URL,
          REPOSITORY_CATALOG_PUBLISHED: false,
          GOOGLE_DRIVE_ENABLED: false,
          GOOGLE_CLIENT_ID: null,
          GOOGLE_API_KEY: null,
          GOOGLE_APP_ID: null,
          TEMPLATE: TEMPLATE_DEFAULT_ID,
          TEMPLATE_PRIMARY_COLOR: null,
          TEMPLATE_RADIUS: null,
          TEMPLATE_FONT_SANS: null,
          SETUP_COMPLETED: false,
          SETUP_CURRENT_STEP: 'admin',
          DATA_DRIVER: null,
          SECRETS_CONFIGURED: SettingPresenter.secretsConfigured({}),
          MODEL_CLONE_TABLES: this.builtinTemplates(),
        })
      }

      const existingCloneTables: Array<string | Table> =
        setting.MODEL_CLONE_TABLES ?? []

      // The AI fields are reconciled before the cut: the effective provider,
      // model and base URL come from `llmConfig`, and not from the raw
      // document, because of the legacy `OPENAI_*` mirror.
      const llm = this.llmConfig.resolve(setting)
      // The setup belongs to the installation: the environment document never stores
      // `SETUP_*`, and with `x-workspace` the screen read "setup not completed".
      const instance = (await this.setting.instance()) ?? setting
      const source: Setting = {
        ...setting,
        SETUP_COMPLETED: instance.SETUP_COMPLETED,
        SETUP_CURRENT_STEP: instance.SETUP_CURRENT_STEP,
        // It lives in the instance document, not in the environment's.
        DATA_DRIVER: await this.setting.dataDriver(),
        // The theme lives in the instance document too.
        TEMPLATE: instance.TEMPLATE ?? TEMPLATE_DEFAULT_ID,
        TEMPLATE_PRIMARY_COLOR: instance.TEMPLATE_PRIMARY_COLOR ?? null,
        TEMPLATE_RADIUS: instance.TEMPLATE_RADIUS ?? null,
        TEMPLATE_FONT_SANS: instance.TEMPLATE_FONT_SANS ?? null,
        AI_LLM_PROVIDER: llm.provider,
        LLM_API_KEY: llm.apiKey,
        LLM_MODEL: llm.model,
        LLM_BASE_URL: llm.baseUrl,
        OPENAI_API_KEY: llm.apiKey,
        OPENAI_MODEL: llm.model,
      }

      const common = {
        FILE_UPLOAD_ACCEPTED: setting.FILE_UPLOAD_ACCEPTED?.split(';') ?? [],
        MODEL_CLONE_TABLES: [
          ...this.builtinTemplates(),
          ...existingCloneTables,
        ],
      }

      // Whoever administers sees the configuration fields and the indicator of which
      // credential is already stored -- never its value.
      if (canManageSettings) {
        return right({
          ...SettingPresenter.forManager(source),
          ...common,
          SECRETS_CONFIGURED: SettingPresenter.secretsConfigured(source),
        })
      }

      return right({
        ...SettingPresenter.forAuthenticated(source),
        ...common,
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/settings > show][error]')
      return left(
        HTTPException.InternalServerError(
          t('setting.settings_read_error'),
          'ADMINISTRATOR_SETTING_SHOW_ERROR',
        ),
      )
    }
  }
}
