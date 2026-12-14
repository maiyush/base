import { LOGGER_OBJECT_TYPE, left, right } from '@lowcodejs/shared'
import type { Either, Logger } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { rowShowException } from '#features/_shared.row-detail'
import { rowSignals } from '#features/workspace/_shared.row-signals'
import type { WorkspaceRowHistoryPayload } from '#features/workspace/rows/rows.validator'
import { LoggerRepository } from '#repositories/logger/logger.repository'
import I18nService from '#services/i18n/i18n.service'
import RowDetailService from '#services/row-detail/row-detail.service'

type Response = Either<HTTPException, { data: Logger[] }>

/**
 * The history of a row: the audit logs that name its id, newest first. The
 * row is read first by the detail, with the read guard: whoever does not see
 * the row does not see its history.
 */
@Service()
export default class WorkspaceRowHistoryUseCase {
  /** The latest changes are enough for the item's "Histórico de versões". */
  static readonly LIMIT = 100

  constructor(
    private readonly rowDetail: RowDetailService,
    private readonly logs: LoggerRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: WorkspaceRowHistoryPayload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const shown = await this.rowDetail.show(rowSignals(payload))
      if (shown.isLeft()) return left(rowShowException(t, shown.value))

      const data = await this.logs.pageMatching({
        criteria: {
          actions: null,
          objects: [LOGGER_OBJECT_TYPE.ROW],
          users: [],
          period: null,
          objectId: shown.value.row._id,
        },
        sort: { createdAt: 'desc' },
        skip: 0,
        limit: WorkspaceRowHistoryUseCase.LIMIT,
      })

      return right({ data })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/rows > history][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_HISTORY_ERROR',
        ),
      )
    }
  }
}
