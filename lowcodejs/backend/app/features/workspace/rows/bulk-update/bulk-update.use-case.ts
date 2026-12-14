import type { Either } from '@lowcodejs/shared'
import { left, right } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { RowEditUseCase } from '#features/_shared.row-edit.base'
import type { WorkspaceRowBulkUpdatePayload } from '#features/workspace/rows/rows.validator'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'
import RowEditService from '#services/row-edit/row-edit.service'
import RowProjectionService from '#services/row-projection/row-projection.service'

type Result = { modified: number; errors?: Record<string, string> }

type Response = Either<HTTPException, Result>

/**
 * Updates the same set of fields (`data`) on several records.
 *
 * It fully reuses the `update` edit (`RowEditService`:
 * validation, password hash, beforeSave script and mention notification),
 * running it once per id,
 * sequentially (without `Promise.all`, so as not to pressure the scripts VM nor
 * the data connection). That way each record ends up identical to what it would be if edited
 * individually. Per-record failures do not abort the batch: each id that fails
 * goes into the `errors` map (id -> code), the rest keeps being updated.
 */
@Service()
export default class WorkspaceRowBulkUpdateUseCase extends RowEditUseCase {
  // Construtor explicito: ver `WorkspaceRowUpdateUseCase`.
  constructor(
    protected readonly rowEdit: RowEditService,
    protected readonly projection: RowProjectionService,
    private readonly tables: TableRepository,
    private readonly i18n: I18nService,
  ) {
    super()
  }

  async execute(payload: WorkspaceRowBulkUpdatePayload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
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

      const errors: Record<string, string> = {}
      let modified = 0

      for (const _id of payload.ids) {
        // A new object per iteration: editRow() mutates the `data` it receives.
        const result = await this.editRow(t, {
          data: { ...payload.data },
          slug: payload.slug,
          _id,
          actorUserId: payload.actor?.id,
          ...(payload.__ownOnly && { __ownOnly: true }),
          __isOwner: payload.__isOwner,
          __isAdministrator: payload.__isAdministrator,
          locale: payload.locale,
        })

        if (result.isRight()) {
          modified += 1
        } else if (result.value.code !== 'OWN_ROW_ONLY') {
          // A contributor guest: records of other owners are silently ignored
          // ("only yours" scope), they do not become a batch error.
          errors[_id] = result.value.code
        }
      }

      return right({
        modified,
        ...(Object.keys(errors).length > 0 && { errors }),
      })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/rows > bulk-update][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_BULK_UPDATE_ERROR',
        ),
      )
    }
  }
}
