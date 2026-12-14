import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  WorkspaceTableDeletePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  tableNotFoundException,
  tablePurgeException,
} from '#features/workspace/tables/_shared.table-refusal'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'
import TablePurgeService from '#services/table-purge/table-purge.service'

type Response = Either<HTTPException, null>
type Payload = Merge<WorkspaceTableDeletePayload, WithLocale>

@Service()
export default class WorkspaceTableDeleteUseCase {
  constructor(
    private readonly tables: TableRepository,
    private readonly tablePurge: TablePurgeService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const table = await this.tables.findBySlug(payload.slug)

      if (!table) return left(tableNotFoundException(t))

      // Permanent deletion only from the trash, like the batch and emptying:
      // the active table went away with its rows in one click.
      const purgeable = table.ensurePurgeable()
      if (purgeable.isLeft())
        return left(tablePurgeException(t, purgeable.value))

      // The purge removes the fields the read brings, then the document.
      const detail = await this.tables.detail(table.id)
      if (!detail) return left(tableNotFoundException(t))
      await this.tablePurge.purge(detail)

      return right(null)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/tables > delete][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_TABLE_DELETE_ERROR',
        ),
      )
    }
  }
}
