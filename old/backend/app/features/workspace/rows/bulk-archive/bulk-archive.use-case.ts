import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  RowRequesterSignals,
  WorkspaceRowBulkArchivePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { OptionalActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { RowRepository } from '#repositories/row/row.repository'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'

type Response = Either<HTTPException, { modified: number }>

/** A contributor guest (`__ownOnly`) only reaches their own records. */
type Payload = Merge<
  WorkspaceRowBulkArchivePayload,
  Merge<OptionalActor, Pick<RowRequesterSignals, '__ownOnly'>>
>

@Service()
export default class WorkspaceRowBulkArchiveUseCase {
  constructor(
    private readonly rows: RowRepository,
    private readonly rowAccessGuard: RowAccessGuardService,
    private readonly tables: TableRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const table = await this.tables.activeDetailBySlug(payload.slug)

      if (!table) {
        return left(
          HTTPException.NotFound(
            t('common.table_not_found'),
            'TABLE_NOT_FOUND',
          ),
        )
      }

      let creatorId: string | undefined = undefined
      if (payload.__ownOnly) creatorId = payload.actor?.id

      const allowedIds = await this.rowAccessGuard.filterWritableIds({
        table,
        ids: payload.ids,
        actorUserId: payload.actor?.id,
        operation: 'delete',
      })

      if (allowedIds.length === 0) {
        return right({ modified: 0 })
      }

      const modified = await this.rows.bulkTrash({
        table,
        ids: allowedIds,
        ...(creatorId && { creatorId }),
      })

      return right({ modified })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/rows > bulk-archive][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_BULK_ARCHIVE_ERROR',
        ),
      )
    }
  }
}
