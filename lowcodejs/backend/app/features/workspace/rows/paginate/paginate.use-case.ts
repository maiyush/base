import { left, right } from '@lowcodejs/shared'
import type { Either, Row } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { Paginated } from '#core/response'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { rowListException } from '#features/_shared.row-list'
import { rowSignals } from '#features/workspace/_shared.row-signals'
import type { WorkspaceRowPaginatePayload } from '#features/workspace/rows/rows.validator'
import I18nService from '#services/i18n/i18n.service'
import RowListService from '#services/row-list/row-list.service'
import RowProjectionService from '#services/row-projection/row-projection.service'

type Response = Either<HTTPException, Paginated<Row>>

type Payload = WorkspaceRowPaginatePayload

@Service()
export default class WorkspaceRowPaginateUseCase {
  constructor(
    private readonly rowList: RowListService,
    private readonly projection: RowProjectionService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const { query, ...viewer } = payload
      const signals = rowSignals(viewer)
      const result = await this.rowList.paginate({ ...query, ...signals })
      if (result.isLeft()) return left(rowListException(t, result.value))
      const { meta, data, table, hidden } = result.value
      return right({
        meta,
        data: await this.projection.list(data, { ...signals, table, hidden }),
      })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/rows > paginate][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_PAGINATE_ERROR',
        ),
      )
    }
  }
}
