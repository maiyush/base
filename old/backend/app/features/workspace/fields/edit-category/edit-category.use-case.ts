import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Field,
  Merge,
  WorkspaceFieldEditCategoryPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  fieldCategoryEditException,
  fieldNotFoundException,
} from '#features/workspace/_shared.field-refusal'
import { FieldRepository } from '#repositories/field/field.repository'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, { field: Field }>

type Payload = Merge<WorkspaceFieldEditCategoryPayload, WithLocale>

/**
 * Renames and/or moves a node of the tree (a folder of the FILES style). The
 * rows keep the node id, so nothing changes in them.
 */
@Service()
export default class WorkspaceFieldEditCategoryUseCase {
  constructor(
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

      const edited = field.editCategory(payload.categoryId, {
        label: payload.label,
        parentId: payload.parentId,
        index: payload.index,
      })
      if (edited.isLeft())
        return left(fieldCategoryEditException(t, edited.value))

      const updatedField = await this.fields.save(edited.value)
      // Removed between the read above and this write: same answer as when
      // the read itself misses it.
      if (!updatedField) return left(fieldNotFoundException(t))

      return right({ field: updatedField })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/fields > edit-category][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_FIELD_EDIT_CATEGORY_ERROR',
        ),
      )
    }
  }
}
