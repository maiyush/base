import type { Either } from '@lowcodejs/shared'
import { FIELD_TYPE, left, right, RowValues } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { RowEditUseCase } from '#features/_shared.row-edit.base'
import { fieldNotFoundException } from '#features/workspace/_shared.field-refusal'
import type { WorkspaceRowBulkCategoryPayload } from '#features/workspace/rows/rows.validator'
import { RowRepository } from '#repositories/row/row.repository'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'
import RowEditService from '#services/row-edit/row-edit.service'
import RowProjectionService from '#services/row-projection/row-projection.service'

type Result = { modified: number; errors?: Record<string, string> }

type Response = Either<HTTPException, Result>

/**
 * Puts several rows in and takes them out of folders (nodes of a CATEGORY)
 * without touching the other folders of each one: the "copy to" and the drag
 * of the FILES style.
 *
 * Each row goes through the common edit (`RowEditService`: row guard, node
 * validation, `beforeSave`), one at a time, like `bulk-update`. The value read
 * here only builds the write body; whoever decides whether the account may
 * write is the edit. A per-row failure goes into `errors` and does not abort
 * the batch.
 */
@Service()
export default class WorkspaceRowBulkCategoryUseCase extends RowEditUseCase {
  // Explicit constructor: see `WorkspaceRowUpdateUseCase`.
  constructor(
    protected readonly rowEdit: RowEditService,
    protected readonly projection: RowProjectionService,
    private readonly tables: TableRepository,
    private readonly rows: RowRepository,
    private readonly i18n: I18nService,
  ) {
    super()
  }

  async execute(payload: WorkspaceRowBulkCategoryPayload): Promise<Response> {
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

      const field = table.fields.find(
        (entry) =>
          entry._id.toString() === payload.fieldId &&
          entry.type === FIELD_TYPE.CATEGORY &&
          !entry.trashed,
      )
      if (!field) return left(fieldNotFoundException(t))

      const add = payload.addIds ?? []
      const remove = new Set(payload.removeIds ?? [])
      const errors: Record<string, string> = {}
      let modified = 0

      for (const _id of payload.ids) {
        const row = await this.rows.findOne(table, {
          filter: { _id },
          populate: false,
        })
        if (!row) {
          errors[_id] = 'ROW_NOT_FOUND'
          continue
        }

        // A single CATEGORY stores a loose id; both become a list of ids.
        const kept = RowValues.textItems(RowValues.itemsOf(row[field.slug]))
          .filter((id) => id !== '')
          .filter((id) => !remove.has(id))
        const next = [...new Set([...kept, ...add])]

        const result = await this.editRow(t, {
          data: { [field.slug]: next },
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
          // A contributor guest: rows of other owners stay out silently, as
          // in `bulk-update`.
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
      logger.error({ err: error }, '[workspace/rows > bulk-category][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_BULK_CATEGORY_ERROR',
        ),
      )
    }
  }
}
