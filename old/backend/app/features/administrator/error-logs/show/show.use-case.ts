import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  ErrorLog,
  Merge,
  ErrorLogIdentifierParams,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { ErrorLogRepository } from '#repositories/error-log/error-log.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, ErrorLog>
type Payload = Merge<Readonly<ErrorLogIdentifierParams>, WithLocale>

@Service()
export default class AdministratorErrorLogShowUseCase {
  constructor(
    private readonly errorLogs: ErrorLogRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute({ locale, id }: Payload): Promise<Response> {
    const t = this.i18n.translator(locale)
    try {
      // The environment filter comes from the model's `ScopedCollection` scope.
      // Resolved or open, it returns the same: the detail screen is the same and
      // offers resolve/reopen.
      const errorLog = await this.errorLogs.detail(id)

      if (!errorLog)
        return left(
          HTTPException.NotFound(
            t('logger.error_log_not_found'),
            'ERROR_LOG_NOT_FOUND',
          ),
        )

      return right(errorLog)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/error-logs > show][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_ERROR_LOG_SHOW_ERROR',
        ),
      )
    }
  }
}
