import { randomUUID } from 'crypto'

import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Category,
  Field,
  Merge,
  WorkspaceFieldCopyCategoryPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  fieldCategoryCopyException,
  fieldNotFoundException,
} from '#features/workspace/_shared.field-refusal'
import { FieldRepository } from '#repositories/field/field.repository'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, { node: Category; field: Field }>

type Payload = Merge<WorkspaceFieldCopyCategoryPayload, WithLocale>

/**
 * Copy and paste of a node: the subtree comes back with new ids. The rows
 * stay only in the original, as Drive folders (copying a folder does not
 * duplicate its files).
 */
@Service()
export default class WorkspaceFieldCopyCategoryUseCase {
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

      const copied = field.copyCategory(
        payload.categoryId,
        payload.parentId ?? null,
        {
          id: randomUUID,
          label: (original, attempt) =>
            WorkspaceFieldCopyCategoryUseCase.copyLabel(t, original, attempt),
        },
      )
      if (copied.isLeft())
        return left(fieldCategoryCopyException(t, copied.value))

      const updatedField = await this.fields.save(field)
      // Removed between the read above and this write: same answer as when
      // the read itself misses it.
      if (!updatedField) return left(fieldNotFoundException(t))

      return right({ node: copied.value, field: updatedField })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/fields > copy-category][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_FIELD_COPY_CATEGORY_ERROR',
        ),
      )
    }
  }

  /** "Livros (cópia)", then "Livros (cópia 2)"..., in the language of who pastes. */
  private static copyLabel(
    t: Translate,
    label: string,
    attempt: number,
  ): string {
    if (attempt === 1)
      return t({ key: 'field.category_copy_label', params: { label } })
    return t({
      key: 'field.category_copy_label_numbered',
      params: { label, attempt },
    })
  }
}
