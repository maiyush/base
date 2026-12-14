import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  LoggerListed,
  Merge,
  AdministratorAuditLogShowPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { LoggerRepository } from '#repositories/logger/logger.repository'
import I18nService from '#services/i18n/i18n.service'
import LoggerObjectLabelService from '#services/logger-object-label/logger-object-label.service'

type Response = Either<HTTPException, LoggerListed>
type Payload = Merge<Readonly<AdministratorAuditLogShowPayload>, WithLocale>

@Service()
export default class AdministratorAuditLogShowUseCase {
  constructor(
    private readonly loggers: LoggerRepository,
    private readonly objectLabel: LoggerObjectLabelService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      // `user`, `creator` and `updater` arrive populated by the repository; the
      // environment filter comes from the `ScopedCollection` scope.
      // Without the `AUDIT_LOG_ACTIONS` cut: it belongs to the listing and the totals,
      // and whoever arrives with the ID has already seen the record.
      const logger = await this.loggers.detail(payload._id)

      if (!logger)
        return left(
          HTTPException.NotFound(t('logger.not_found'), 'LOGGER_NOT_FOUND'),
        )

      const labels = await this.objectLabel.labels([logger])
      return right({ ...logger, objectLabel: labels.get(logger._id) ?? null })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/audit-logs > show][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_AUDIT_LOG_SHOW_ERROR',
        ),
      )
    }
  }
}
