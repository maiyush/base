import { left, right } from '@lowcodejs/shared'
import type { Either, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  ErrorLogPresenter,
  type ErrorLogResolutionView,
} from '#features/administrator/error-logs/error-logs.presenter'
import { ErrorLogRepository } from '#repositories/error-log/error-log.repository'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'

type Payload = Merge<
  Readonly<{
    id: string
    resolved: boolean
  }>,
  WithLocale
>

type Response = Either<HTTPException, ErrorLogResolutionView>

@Service()
export default class AdministratorErrorLogResolveUseCase {
  constructor(
    private readonly errorLogs: ErrorLogRepository,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute({ locale, id, resolved }: Payload): Promise<Response> {
    const t = this.i18n.translator(locale)
    try {
      // Resolved or open, it finds the same: re-marking an equal state is still
      // "found the record".
      const errorLog = await this.errorLogs.findById(id)

      if (!errorLog) {
        return left(
          HTTPException.NotFound(
            t('logger.error_log_not_found'),
            'ERROR_LOG_NOT_FOUND',
          ),
        )
      }

      if (resolved) errorLog.resolve(this.date.now())
      if (!resolved) errorLog.reopen()

      await this.errorLogs.save(errorLog)

      return right(ErrorLogPresenter.resolution(errorLog))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/error-logs > resolve][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_ERROR_LOG_RESOLVE_ERROR',
        ),
      )
    }
  }
}
