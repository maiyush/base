import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Field as Entity,
  Merge,
  WorkspaceFieldGroupShowPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { tableLookupException } from '#features/_shared.table-refusal'
import { groupLookup } from '#features/workspace/_shared.field-group'
import { fieldNotFoundException } from '#features/workspace/_shared.field-refusal'
import { FieldRepository } from '#repositories/field/field.repository'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, Entity>
type Payload = Merge<WorkspaceFieldGroupShowPayload, WithLocale>

@Service()
export default class WorkspaceFieldGroupShowUseCase {
  constructor(
    private readonly fields: FieldRepository,
    private readonly tables: TableRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const found = groupLookup(
        await this.tables.activeDetailBySlug(payload.slug),
        payload.groupSlug,
      )
      if (found.isLeft()) return left(tableLookupException(t, found.value))

      // The trash field too, as in the table field `show` (FE-055):
      // sending the child to the trash through the edit screen redoes this GET, and the
      // 404 swapped the warning and "Restaurar" for "Houve um problema".
      // The `fieldId` comes from the path and the group comes from `:groupSlug`: the boundary is
      // the group itself, which is narrower than the table -- a group field
      // lives in `group.fields`, and not in `table.fields`.
      const field = await this.fields.detailInScope(
        found.value.group,
        payload.fieldId,
        {
          includeTrashed: true,
        },
      )
      if (!field) return left(fieldNotFoundException(t))

      return right(field)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/field-groups > show][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_FIELD_GROUP_SHOW_ERROR',
        ),
      )
    }
  }
}
