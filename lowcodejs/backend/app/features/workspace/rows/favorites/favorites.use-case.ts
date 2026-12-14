import { left, right } from '@lowcodejs/shared'
import type { Either } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { WorkspaceRowFavoritesPayload } from '#features/workspace/rows/rows.validator'
import { RowFavoriteRepository } from '#repositories/row-favorite/row-favorite.repository'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, { ids: string[] }>

/**
 * The ids the reader marked as favorites in this table: the star of each
 * item's menu. The rows themselves come through the listing
 * (`?favorites=true`), which goes through the read guard.
 */
@Service()
export default class WorkspaceRowFavoritesUseCase {
  constructor(
    private readonly tables: TableRepository,
    private readonly favorites: RowFavoriteRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: WorkspaceRowFavoritesPayload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const table = await this.tables.activeDetailBySlug(payload.slug)
      if (!table) {
        return left(
          HTTPException.NotFound(
            t('common.table_not_found'),
            'TABLE_NOT_FOUND',
          ),
        )
      }

      const ids = await this.favorites.rowIdsOf(payload.actor.id, table._id)
      return right({ ids })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/rows > favorites][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_FAVORITES_ERROR',
        ),
      )
    }
  }
}
