import { randomUUID } from 'crypto'

import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Category,
  Field,
  Merge,
  WorkspaceFieldAddCategoryPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  fieldCategoryAddException,
  fieldNotFoundException,
} from '#features/workspace/_shared.field-refusal'
import { FieldRepository } from '#repositories/field/field.repository'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<
  HTTPException,
  {
    node: {
      id: string
      label: string
      parentId: string | null
    }
    field: Field
  }
>

type Payload = Merge<WorkspaceFieldAddCategoryPayload, WithLocale>

@Service()
export default class WorkspaceFieldAddCategoryUseCase {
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

      const node: Category = {
        id: randomUUID(),
        label: payload.label,
        children: [],
      }
      const parentId = payload.parentId ?? null

      const added = field.addCategory(node, parentId)
      if (added.isLeft()) return left(fieldCategoryAddException(t, added.value))

      const updatedField = await this.fields.save(added.value)
      // Removed between the read above and this write: same answer as when
      // the read itself misses it.
      if (!updatedField) return left(fieldNotFoundException(t))

      return right({
        node: {
          id: node.id,
          label: node.label,
          parentId,
        },
        field: updatedField,
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/fields > add-category][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_FIELD_ADD_CATEGORY_ERROR',
        ),
      )
    }
  }
}
