import { left, right, AUDIT_LOG_ACTIONS_DEFAULT } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  AdministratorAuditLogStatsPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { LoggerRepository } from '#repositories/logger/logger.repository'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'
import LoggerAuditFilterService from '#services/logger-audit-filter/logger-audit-filter.service'
import SettingService from '#services/setting/setting.service'

type Response = Either<
  HTTPException,
  {
    total: number
    today: number
    byAction: Record<string, number>
  }
>

type Payload = Merge<Readonly<AdministratorAuditLogStatsPayload>, WithLocale>

@Service()
export default class AdministratorAuditLogStatsUseCase {
  constructor(
    private readonly loggers: LoggerRepository,
    private readonly filter: LoggerAuditFilterService,
    private readonly setting: SettingService,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const setting = await this.setting.current()
      const enabled = setting?.AUDIT_LOG_ACTIONS ?? AUDIT_LOG_ACTIONS_DEFAULT
      const criteria = this.filter.build(payload, enabled)

      const stats = await this.loggers.stats(
        criteria,
        this.date.startOfTodayIn(payload.timeZone),
      )

      return right(stats)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/audit-logs > stats][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_AUDIT_LOG_STATS_ERROR',
        ),
      )
    }
  }
}
