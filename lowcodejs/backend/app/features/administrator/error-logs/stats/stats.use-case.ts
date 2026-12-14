import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  AdministratorErrorLogStatsPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { ErrorLogRepository } from '#repositories/error-log/error-log.repository'
import { DateContract } from '#services/date/date.contract'
import ErrorLogFilterService from '#services/error-log-filter/error-log-filter.service'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<
  HTTPException,
  {
    total: number
    today: number
    server: number
    client: number
  }
>

type Payload = Merge<Readonly<AdministratorErrorLogStatsPayload>, WithLocale>

@Service()
export default class AdministratorErrorLogStatsUseCase {
  constructor(
    private readonly errorLogs: ErrorLogRepository,
    private readonly filter: ErrorLogFilterService,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const criteria = this.filter.build(payload)

      const stats = await this.errorLogs.stats(
        criteria,
        this.date.startOfTodayIn(payload.timeZone),
      )

      return right(stats)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/error-logs > stats][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_ERROR_LOG_STATS_ERROR',
        ),
      )
    }
  }
}
