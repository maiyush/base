import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  WorkspaceTableBulkArchivePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { TableRepository } from '#repositories/table/table.repository'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, { modified: number }>
type Payload = Merge<WorkspaceTableBulkArchivePayload, WithActor>

@Service()
export default class WorkspaceTableBulkArchiveUseCase {
  constructor(
    private readonly tables: TableRepository,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      // The route has no `:slug`, so `TableAccessMiddleware` loads no
      // table at all and the per-table authorization never happened: the body
      // ids went straight to `updateMany`. In bulk only what is yours falls; to
      // act on the table of another owner there is the singular route, which loads
      // the table and goes through the guard.
      const eligible: string[] = []
      for (const table of await this.tables.findActiveByIds(payload.ids)) {
        if (table.isOwnedBy(payload.actor.id)) eligible.push(table.id)
      }

      const modified = await this.tables.trash(eligible, this.date.now())

      return right({ modified })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/tables > bulk-archive][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_TABLE_BULK_ARCHIVE_ERROR',
        ),
      )
    }
  }
}
