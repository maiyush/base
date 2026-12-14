import { left, right } from '@lowcodejs/shared'
import type { Either, Row } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { rowShowException } from '#features/_shared.row-detail'
import { rowSignals } from '#features/workspace/_shared.row-signals'
import type { WorkspaceRowShowPayload } from '#features/workspace/rows/rows.validator'
import I18nService from '#services/i18n/i18n.service'
import RowDetailService from '#services/row-detail/row-detail.service'
import RowProjectionService from '#services/row-projection/row-projection.service'

type Response = Either<HTTPException, Row>

type Payload = WorkspaceRowShowPayload

@Service()
export default class WorkspaceRowShowUseCase {
  constructor(
    private readonly rowDetail: RowDetailService,
    private readonly projection: RowProjectionService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const signals = rowSignals(payload)
      const result = await this.rowDetail.show(signals)
      if (result.isLeft()) return left(rowShowException(t, result.value))
      const { row, table } = result.value
      return right(await this.projection.detail(row, { ...signals, table }))
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/rows > show][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_SHOW_ERROR',
        ),
      )
    }
  }
}
