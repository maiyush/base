import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Field,
  Merge,
  WorkspaceFieldDeleteCategoryPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  fieldCategoryRemoveException,
  fieldNotFoundException,
} from '#features/workspace/_shared.field-refusal'
import { FieldRepository } from '#repositories/field/field.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<
  HTTPException,
  {
    field: Field
    removedIds: Array<string>
  }
>

type Payload = Merge<WorkspaceFieldDeleteCategoryPayload, WithLocale>

@Service()
export default class WorkspaceFieldDeleteCategoryUseCase {
  constructor(
    private readonly rows: RowRepository,
    private readonly tables: TableRepository,
    private readonly fields: FieldRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const table = await this.tables.activeDetailBySlug(payload.slug)
      if (!table)
        return left(
          HTTPException.NotFound(
            t('common.table_not_found'),
            'TABLE_NOT_FOUND',
          ),
        )

      const field = await this.fields.findInScope(table, payload._id)
      if (!field) return left(fieldNotFoundException(t))
      const { slug } = field.snapshot()

      const removed = field.removeCategory(payload.categoryId)
      if (removed.isLeft())
        return left(fieldCategoryRemoveException(t, removed.value))
      const removedIds = removed.value

      const updatedField = await this.fields.save(field)
      // Removed between the read above and this write: same answer as when
      // the read itself misses it.
      if (!updatedField) return left(fieldNotFoundException(t))

      // The linked rows are not deleted: they only lose the reference to the node and
      // the descendants, and fall into "no category".
      await this.rows.pullValues(table, slug, removedIds)

      return right({
        field: updatedField,
        removedIds,
      })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[workspace/fields > delete-category][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_FIELD_DELETE_CATEGORY_ERROR',
        ),
      )
    }
  }
}
