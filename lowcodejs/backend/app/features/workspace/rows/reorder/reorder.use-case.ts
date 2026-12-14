import type { Either } from '@lowcodejs/shared'
import { left, right } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { rowReorderException } from '#features/_shared.row-reorder'
import { rowSignals } from '#features/workspace/_shared.row-signals'
import type { WorkspaceRowReorderPayload } from '#features/workspace/rows/rows.validator'
import I18nService from '#services/i18n/i18n.service'
import RowReorderService from '#services/row-reorder/row-reorder.service'

type Result = { modified: number }

type Response = Either<HTTPException, Result>

/** Writes only the position of several rows: see `RowReorderService`. */
@Service()
export default class WorkspaceRowReorderUseCase {
  constructor(
    private readonly rowReorder: RowReorderService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: WorkspaceRowReorderPayload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const result = await this.rowReorder.reorder(rowSignals(payload))
      if (result.isLeft()) return left(rowReorderException(t, result.value))
      return right({ modified: result.value })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/rows > reorder][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_REORDER_ERROR',
        ),
      )
    }
  }
}
