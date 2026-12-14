import { left, right } from '@lowcodejs/shared'
import type { Either, Row } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { rowCreateException } from '#features/_shared.row-edit'
import { rowSignals } from '#features/workspace/_shared.row-signals'
import type { WorkspaceRowCreatePayload } from '#features/workspace/rows/rows.validator'
import I18nService from '#services/i18n/i18n.service'
import RowEditService from '#services/row-edit/row-edit.service'
import RowProjectionService from '#services/row-projection/row-projection.service'

type Response = Either<HTTPException, Row>

type Payload = WorkspaceRowCreatePayload

@Service()
export default class WorkspaceRowCreateUseCase {
  constructor(
    private readonly rowEdit: RowEditService,
    private readonly projection: RowProjectionService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const signals = rowSignals(payload)
      const result = await this.rowEdit.create({
        ...signals,
        locale: payload.locale,
      })
      if (result.isLeft()) return left(rowCreateException(t, result.value))
      // The response follows the detail visibility, like `show` (6.19).
      const { row, table } = result.value
      return right(
        await this.projection.detail(row, {
          table,
          actorUserId: signals.actorUserId,
          isOwner: signals.__isOwner,
          isAdministrator: signals.__isAdministrator,
        }),
      )
    } catch (error) {
      // Cardinality/link (RELATIONSHIP) violations arrive as an
      // HTTPException through the row driver; preserves the original code/cause.
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/rows > create][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_CREATE_ERROR',
        ),
      )
    }
  }
}
