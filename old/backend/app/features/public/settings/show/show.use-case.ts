import type { Either } from '@lowcodejs/shared'
import {
  left,
  right,
  SETTING_BRAND_DEFAULTS,
  TEMPLATE_DEFAULT_ID,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import I18nService from '#services/i18n/i18n.service'
import SettingService from '#services/setting/setting.service'
import { TemplateContract } from '#services/template/template.contract'

/**
 * Allowlist of what comes out without a session: the SSR calls this route without a cookie. Storage,
 * e-mail, AI key, upload, pagination, template tables and locale stay out.
 *
 * `SETUP_CURRENT_STEP` stays in the contract, but always comes out `null`: the
 * wizard step told whoever looked from outside that the bootstrap window is open and
 * how far it got. Whoever needs it is the wizard, and it reads it from
 * `GET /setup/status` with the bootstrap secret.
 */
type PublicSetting = {
  SYSTEM_NAME: string
  SYSTEM_DESCRIPTION: string
  LOGO_SMALL_URL: string | null
  LOGO_LARGE_URL: string | null
  LOGO_SMALL_DARK_URL: string | null
  LOGO_LARGE_DARK_URL: string | null
  LOGIN_BACKGROUND_URL: string | null
  AI_ASSISTANT_ENABLED: boolean
  CHAT_HISTORY_ENABLED: boolean
  SETUP_COMPLETED: boolean
  SETUP_CURRENT_STEP: string | null
  /** The template in use (the `default` if the stored one left the disk). */
  TEMPLATE: string
  /** Changes with each template version: busts the `theme.css` cache. */
  TEMPLATE_VERSION: string
  TEMPLATE_PRIMARY_COLOR: string | null
  TEMPLATE_RADIUS: string | null
  TEMPLATE_FONT_SANS: string | null
}

type PublicTheme = Pick<
  PublicSetting,
  | 'TEMPLATE'
  | 'TEMPLATE_VERSION'
  | 'TEMPLATE_PRIMARY_COLOR'
  | 'TEMPLATE_RADIUS'
  | 'TEMPLATE_FONT_SANS'
>

type Response = Either<HTTPException, PublicSetting>

const PUBLIC_DEFAULTS: Readonly<PublicSetting> = {
  SYSTEM_NAME: SETTING_BRAND_DEFAULTS.SYSTEM_NAME,
  SYSTEM_DESCRIPTION: SETTING_BRAND_DEFAULTS.SYSTEM_DESCRIPTION,
  LOGO_SMALL_URL: null,
  LOGO_LARGE_URL: null,
  LOGO_SMALL_DARK_URL: null,
  LOGO_LARGE_DARK_URL: null,
  LOGIN_BACKGROUND_URL: null,
  AI_ASSISTANT_ENABLED: false,
  CHAT_HISTORY_ENABLED: false,
  SETUP_COMPLETED: false,
  SETUP_CURRENT_STEP: null,
  TEMPLATE: TEMPLATE_DEFAULT_ID,
  TEMPLATE_VERSION: '0',
  TEMPLATE_PRIMARY_COLOR: null,
  TEMPLATE_RADIUS: null,
  TEMPLATE_FONT_SANS: null,
}

@Service()
export default class PublicSettingShowUseCase {
  constructor(
    private readonly setting: SettingService,
    private readonly templates: TemplateContract,
    private readonly i18n: I18nService,
  ) {}

  /**
   * The theme is the installation's, even with `x-workspace`. A stored
   * template that left the disk falls back to the `default`, and the fine
   * adjustment (which belongs to that template) does not follow.
   */
  private async theme(): Promise<PublicTheme> {
    const instance = await this.setting.instance()
    const stored = instance?.TEMPLATE ?? TEMPLATE_DEFAULT_ID
    const entry = await this.templates.resolve(stored)

    if (!entry) {
      return {
        TEMPLATE: TEMPLATE_DEFAULT_ID,
        TEMPLATE_VERSION: PUBLIC_DEFAULTS.TEMPLATE_VERSION,
        TEMPLATE_PRIMARY_COLOR: null,
        TEMPLATE_RADIUS: null,
        TEMPLATE_FONT_SANS: null,
      }
    }

    const kept = entry.manifest.id === stored
    return {
      TEMPLATE: entry.manifest.id,
      TEMPLATE_VERSION: entry.manifest.version,
      TEMPLATE_PRIMARY_COLOR:
        (kept && instance?.TEMPLATE_PRIMARY_COLOR) || null,
      TEMPLATE_RADIUS: (kept && instance?.TEMPLATE_RADIUS) || null,
      TEMPLATE_FONT_SANS: (kept && instance?.TEMPLATE_FONT_SANS) || null,
    }
  }

  async execute(payload: WithLocale): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const setting = await this.setting.current()

      if (!setting)
        return right({ ...PUBLIC_DEFAULTS, ...(await this.theme()) })

      const projection: PublicSetting = {
        SYSTEM_NAME: setting.SYSTEM_NAME ?? PUBLIC_DEFAULTS.SYSTEM_NAME,
        SYSTEM_DESCRIPTION:
          setting.SYSTEM_DESCRIPTION ?? PUBLIC_DEFAULTS.SYSTEM_DESCRIPTION,
        LOGO_SMALL_URL: setting.LOGO_SMALL_URL ?? null,
        LOGO_LARGE_URL: setting.LOGO_LARGE_URL ?? null,
        LOGO_SMALL_DARK_URL: setting.LOGO_SMALL_DARK_URL ?? null,
        LOGO_LARGE_DARK_URL: setting.LOGO_LARGE_DARK_URL ?? null,
        LOGIN_BACKGROUND_URL: setting.LOGIN_BACKGROUND_URL ?? null,
        AI_ASSISTANT_ENABLED: setting.AI_ASSISTANT_ENABLED ?? false,
        CHAT_HISTORY_ENABLED: setting.CHAT_HISTORY_ENABLED ?? false,
        SETUP_COMPLETED: setting.SETUP_COMPLETED ?? false,
        SETUP_CURRENT_STEP: PUBLIC_DEFAULTS.SETUP_CURRENT_STEP,
        ...(await this.theme()),
      }

      return right(projection)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[public/settings > show][error]')
      return left(
        HTTPException.InternalServerError(
          t('setting.settings_read_error'),
          'PUBLIC_SETTING_SHOW_ERROR',
        ),
      )
    }
  }
}
