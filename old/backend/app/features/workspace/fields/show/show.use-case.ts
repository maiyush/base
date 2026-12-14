import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Field as Entity,
  Merge,
  WorkspaceFieldShowPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { fieldNotFoundException } from '#features/workspace/_shared.field-refusal'
import { FieldRepository } from '#repositories/field/field.repository'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, Entity>
type Payload = Merge<WorkspaceFieldShowPayload, WithLocale>

@Service()
export default class WorkspaceFieldShowUseCase {
  constructor(
    private readonly fields: FieldRepository,
    private readonly tables: TableRepository,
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

      // The trash field too: the screen shows the warning and "Restaurar" through
      // here, and the table `GET` already lists the field with `trashed` (FE-055).
      // The field `_id` comes from the path and the table comes from `:slug`: without crossing
      // the two, access to one table reached a field of another.
      const field = await this.fields.detailInScope(table, payload._id, {
        includeTrashed: true,
      })
      if (!field) return left(fieldNotFoundException(t))

      return right(field)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/fields > show][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_FIELD_SHOW_ERROR',
        ),
      )
    }
  }
}
