import type { Either } from '@lowcodejs/shared'
import { left, right } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { WorkspaceRowImportCsvPayload } from '#features/workspace/rows/rows.validator'
import { TableRepository } from '#repositories/table/table.repository'
import { CsvImportQueueContract } from '#services/csv-import-queue/csv-import-queue.contract'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'

type Payload = WorkspaceRowImportCsvPayload

type Response = Either<HTTPException, { jobId: string }>

@Service()
export default class WorkspaceRowImportCsvUseCase {
  constructor(
    private readonly tables: TableRepository,
    private readonly csvImportQueue: CsvImportQueueContract,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      if (!payload.csvContent.trim()) {
        return left(
          HTTPException.BadRequest(t('row.csv_file_empty'), 'INVALID_CSV_FILE'),
        )
      }

      const table = await this.tables.activeDetailBySlug(payload.slug)

      if (!table) {
        return left(
          HTTPException.NotFound(
            t('common.table_not_found'),
            'TABLE_NOT_FOUND',
          ),
        )
      }

      const jobId = await this.csvImportQueue.enqueue({
        slug: payload.slug,
        actorUserId: payload.actor.id,
        // The language saved on the account, the job's one (`i18n.md` §3).
        locale: payload.actor.locale,
        csvContent: payload.csvContent,
        workspace: payload.workspace,
        timeZone:
          this.date.resolveTimeZone(payload.timeZone) ??
          this.date.resolveTimeZone(payload.headerTimeZone),
      })

      return right({ jobId })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/rows > import-csv][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_IMPORT_CSV_ERROR',
        ),
      )
    }
  }
}
