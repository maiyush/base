import type { Either, Row } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type HTTPException from '#exceptions/http.exception'
import { RowEditUseCase } from '#features/_shared.row-edit.base'
import { rowSignals } from '#features/workspace/_shared.row-signals'
import type { WorkspaceRowUpdatePayload } from '#features/workspace/rows/rows.validator'
import I18nService from '#services/i18n/i18n.service'
import RowEditService from '#services/row-edit/row-edit.service'
import RowProjectionService from '#services/row-projection/row-projection.service'

type Response = Either<HTTPException, Row>

type Payload = WorkspaceRowUpdatePayload

@Service()
export default class WorkspaceRowUpdateUseCase extends RowEditUseCase {
  // The constructor is explicit, and not inherited: `fastify-decorators` resolves the
  // dependencies through `design:paramtypes`, which is only emitted on the decorated class.
  constructor(
    protected readonly rowEdit: RowEditService,
    protected readonly projection: RowProjectionService,
    private readonly i18n: I18nService,
  ) {
    super()
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    return this.editRow(t, { ...rowSignals(payload), locale: payload.locale })
  }
}
