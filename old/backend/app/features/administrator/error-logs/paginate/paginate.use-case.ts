import { left, right, OrderParams } from '@lowcodejs/shared'
import type {
  Either,
  ErrorLog,
  OrderParam,
  Merge,
  AdministratorErrorLogPaginatePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ResponseEnvelope } from '#core/response'
import type { PaginationMeta } from '#core/response'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { ErrorLogRepository } from '#repositories/error-log/error-log.repository'
import ErrorLogFilterService from '#services/error-log-filter/error-log-filter.service'
import I18nService from '#services/i18n/i18n.service'

type Result = {
  meta: PaginationMeta
  data: ErrorLog[]
}

type Payload = Merge<Readonly<AdministratorErrorLogPaginatePayload>, WithLocale>

type Response = Either<HTTPException, Result>

// Maps the screen's `order-*` search params to the document fields.
// Total over the validator's `order-*`: a new parameter there breaks here.
const SORT_PATH = {
  'order-created-at': 'createdAt',
  'order-status': 'statusCode',
  'order-method': 'method',
  'order-url': 'url',
} as const satisfies Record<
  OrderParam<AdministratorErrorLogPaginatePayload>,
  string
>

@Service()
export default class AdministratorErrorLogPaginateUseCase {
  constructor(
    private readonly filter: ErrorLogFilterService,
    private readonly errorLogs: ErrorLogRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      // The same filter as `/error-logs/stats`: the cards count what the
      // table lists.
      const criteria = this.filter.build(payload)

      // Without `order-*`, the repository lists from newest to oldest; the
      // author arrives only with name and e-mail.
      const data = await this.errorLogs.pageMatching({
        criteria,
        sort: OrderParams.toSort(payload, SORT_PATH),
        skip: (payload.page - 1) * payload.perPage,
        limit: payload.perPage,
      })
      const total = await this.errorLogs.countMatching(criteria)
      const meta = ResponseEnvelope.buildMeta(total, payload)

      return right({ meta, data })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/error-logs > paginate][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_ERROR_LOG_PAGINATE_ERROR',
        ),
      )
    }
  }
}
