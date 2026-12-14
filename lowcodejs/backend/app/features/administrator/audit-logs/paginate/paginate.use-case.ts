import {
  left,
  right,
  AUDIT_LOG_ACTIONS_DEFAULT,
  OrderParams,
} from '@lowcodejs/shared'
import type {
  Either,
  LoggerListed as Entity,
  OrderParam,
  Merge,
  AdministratorAuditLogPaginatePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ResponseEnvelope } from '#core/response'
import type { Paginated } from '#core/response'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { LoggerRepository } from '#repositories/logger/logger.repository'
import I18nService from '#services/i18n/i18n.service'
import LoggerAuditFilterService from '#services/logger-audit-filter/logger-audit-filter.service'
import LoggerObjectLabelService from '#services/logger-object-label/logger-object-label.service'
import SettingService from '#services/setting/setting.service'

type Response = Either<HTTPException, Paginated<Entity>>
type Payload = Merge<Readonly<AdministratorAuditLogPaginatePayload>, WithLocale>

// Maps the screen's `order-*` search params to the document fields.
// Total over the validator's `order-*`: a new parameter there breaks here.
const SORT_PATH = {
  'order-created-at': 'createdAt',
  'order-user': 'user',
  'order-action': 'action',
  'order-object': 'object',
  'order-object-id': 'object_id',
  'order-url': 'url',
} as const satisfies Record<OrderParam<Payload>, string>

@Service()
export default class AdministratorAuditLogPaginateUseCase {
  constructor(
    private readonly loggers: LoggerRepository,
    private readonly filter: LoggerAuditFilterService,
    private readonly setting: SettingService,
    private readonly objectLabel: LoggerObjectLabelService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const setting = await this.setting.current()
      const enabled = setting?.AUDIT_LOG_ACTIONS ?? AUDIT_LOG_ACTIONS_DEFAULT
      const criteria = this.filter.build(payload, enabled)

      // Without `order-*`, the repository lists from newest to oldest.
      const logs = await this.loggers.pageMatching({
        criteria,
        sort: OrderParams.toSort(payload, SORT_PATH),
        skip: (payload.page - 1) * payload.perPage,
        limit: payload.perPage,
      })

      const total = await this.loggers.countMatching(criteria)

      const meta = ResponseEnvelope.buildMeta(total, payload)

      // The "ID do objeto" arrived raw: the label (name/title) comes out in batch.
      const labels = await this.objectLabel.labels(logs)
      const data = logs.map((log) => ({
        ...log,
        objectLabel: labels.get(log._id) ?? null,
      }))

      return right({
        meta,
        data,
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/audit-logs > paginate][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_AUDIT_LOG_PAGINATE_ERROR',
        ),
      )
    }
  }
}
