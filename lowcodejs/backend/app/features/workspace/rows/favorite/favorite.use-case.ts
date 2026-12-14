import { left, right } from '@lowcodejs/shared'
import type { Either } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { rowShowException } from '#features/_shared.row-detail'
import { rowSignals } from '#features/workspace/_shared.row-signals'
import type { WorkspaceRowFavoritePayload } from '#features/workspace/rows/rows.validator'
import { RowFavoriteRepository } from '#repositories/row-favorite/row-favorite.repository'
import I18nService from '#services/i18n/i18n.service'
import RowDetailService from '#services/row-detail/row-detail.service'

type Response = Either<HTTPException, { favorite: boolean }>

/**
 * Marks or unmarks the row as a favorite of the reader (Documents layout).
 * The row is read first by the detail, with the read guard: marking what the
 * account does not see would tell that it exists.
 */
@Service()
export default class WorkspaceRowFavoriteUseCase {
  constructor(
    private readonly rowDetail: RowDetailService,
    private readonly favorites: RowFavoriteRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: WorkspaceRowFavoritePayload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const shown = await this.rowDetail.show(rowSignals(payload))
      if (shown.isLeft()) return left(rowShowException(t, shown.value))
      const { row, table } = shown.value

      if (payload.favorite) {
        await this.favorites.add(payload.actor.id, table._id, row._id)
      } else {
        await this.favorites.remove(payload.actor.id, table._id, row._id)
      }

      return right({ favorite: payload.favorite })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/rows > favorite][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_FAVORITE_ERROR',
        ),
      )
    }
  }
}
