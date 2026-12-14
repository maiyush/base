import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Field,
  Merge,
  WorkspaceFieldGroupListPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { tableLookupException } from '#features/_shared.table-refusal'
import { groupLookup } from '#features/workspace/_shared.field-group'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, Field[]>
type Payload = Merge<WorkspaceFieldGroupListPayload, WithLocale>

@Service()
export default class WorkspaceFieldGroupListUseCase {
  constructor(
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

      return right(found.value.group.fields || [])
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/field-groups > list][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_FIELD_GROUP_LIST_ERROR',
        ),
      )
    }
  }
}
