import { left, right } from '@lowcodejs/shared'
import type { Either, RowFileBatch } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { WorkspaceFileBatchStatusPayload } from '#features/workspace/file-batches/file-batches.validator'
import { RowFileBatchRepository } from '#repositories/row-file-batch/row-file-batch.repository'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'

type Payload = WorkspaceFileBatchStatusPayload

type Response = Either<HTTPException, RowFileBatch>

/**
 * The batch state, for the screen's first paint and for whoever reloaded.
 *
 * The socket serves the open tab; this route serves whoever arrived later. Both
 * sources exist for the same reason in `file-import`.
 */
@Service()
export default class WorkspaceFileBatchStatusUseCase {
  constructor(
    private readonly tables: TableRepository,
    private readonly batches: RowFileBatchRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      // `TableAccessMiddleware` validates the permission on the table **of the URL**, not
      // on the batch's: without the check, `/tables/<other>/rows/imports/files/<id>`
      // would answer with the batch of a table the URL does not name.
      const table = await this.tables.activeDetailBySlug(payload.slug)
      if (!table)
        return left(
          HTTPException.NotFound(
            t('row.file_batch_not_found'),
            'ROW_FILE_BATCH_NOT_FOUND',
          ),
        )

      // 404 and not 403 on every refusal: confirming that the batch exists already leaks
      // another person's work.
      const batch = await this.batches.detailOwned({
        id: payload.batchId,
        owner: payload.actor.id,
        table: table._id.toString(),
      })
      if (!batch)
        return left(
          HTTPException.NotFound(
            t('row.file_batch_not_found'),
            'ROW_FILE_BATCH_NOT_FOUND',
          ),
        )

      return right(batch)
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/file-batches > status][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_FILE_BATCH_STATUS_ERROR',
        ),
      )
    }
  }
}
