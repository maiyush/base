import { left, right } from '@lowcodejs/shared'
import type {
  CategoryPermissions,
  Either,
  Field,
  Merge,
  WorkspaceFieldCategoryPermissionsPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  fieldCategoryPermissionsException,
  fieldNotFoundException,
} from '#features/workspace/_shared.field-refusal'
import { FieldRepository } from '#repositories/field/field.repository'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, { field: Field }>

type Payload = Merge<WorkspaceFieldCategoryPermissionsPayload, WithLocale>

/**
 * "Gerenciar permissões" of a folder (Documents layout): who sees and who
 * edits its items. The row guard reads this on every read and write of the
 * table (`FolderAccessService`, decision #62).
 */
@Service()
export default class WorkspaceFieldCategoryPermissionsUseCase {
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

      // Only the actions that came: an absent one inherits from the parent.
      const permissions: CategoryPermissions = {}
      if (payload.VIEW_ROW) permissions.VIEW_ROW = payload.VIEW_ROW
      if (payload.UPDATE_ROW) permissions.UPDATE_ROW = payload.UPDATE_ROW

      const set = field.setCategoryPermissions(payload.categoryId, permissions)
      if (set.isLeft())
        return left(fieldCategoryPermissionsException(t, set.value))

      const updatedField = await this.fields.save(set.value)
      // Removed between the read above and this write: same answer as when
      // the read itself misses it.
      if (!updatedField) return left(fieldNotFoundException(t))

      return right({ field: updatedField })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[workspace/fields > category-permissions][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_FIELD_CATEGORY_PERMISSIONS_ERROR',
        ),
      )
    }
  }
}
