import { left, right } from '@lowcodejs/shared'
import type { Either, Row } from '@lowcodejs/shared'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { rowEditException } from '#features/_shared.row-edit'
import type RowEditService from '#services/row-edit/row-edit.service'
import type { RowEditInput } from '#services/row-edit/row-edit.service'
import type RowProjectionService from '#services/row-projection/row-projection.service'

/**
 * Base for whoever edits a record through `RowEditService`: the row `update` and
 * `bulk-update` and the MCP `card_update` tool. It keeps the `try` and the
 * edit's 500, which `openapi:generate` reads through each route's `extends`.
 *
 * The subclasses declare `rowEdit` and `projection` in the constructor and call `super()`:
 * `fastify-decorators` resolves through `design:paramtypes`, which is only emitted on the
 * decorated class.
 */
export abstract class RowEditUseCase {
  protected abstract readonly rowEdit: RowEditService
  protected abstract readonly projection: RowProjectionService

  /** Edits a record; the `data` of `input` is mutated. */
  protected async editRow(
    t: Translate,
    input: RowEditInput,
  ): Promise<Either<HTTPException, Row>> {
    try {
      const result = await this.rowEdit.update(input)
      if (result.isLeft()) return left(rowEditException(t, result.value))
      // The response follows the detail visibility, like `show` (6.19).
      const { row, table } = result.value
      return right(
        await this.projection.detail(row, {
          table,
          actorUserId: input.actorUserId,
          isOwner: input.__isOwner,
          isAdministrator: input.__isAdministrator,
        }),
      )
    } catch (error) {
      // Cardinality/link (RELATIONSHIP) violations arrive as an
      // HTTPException through the row driver; preserves the original code/cause.
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[rows > update][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'UPDATE_ROW_TABLE_ERROR',
        ),
      )
    }
  }
}
