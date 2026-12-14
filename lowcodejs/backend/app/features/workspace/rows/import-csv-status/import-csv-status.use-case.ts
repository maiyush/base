import type { Either } from '@lowcodejs/shared'
import { left, right } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import HTTPException from '#exceptions/http.exception'
import type { WorkspaceRowImportCsvStatusPayload } from '#features/workspace/rows/rows.validator'
import { CsvImportQueueContract } from '#services/csv-import-queue/csv-import-queue.contract'
import { CSV_IMPORT_NAMESPACE } from '#services/csv-import-socket/csv-import-socket.contract'
import I18nService from '#services/i18n/i18n.service'
import { JobResultContract } from '#services/job-result/job-result.contract'

type ImportCsvStatus = {
  status: 'processing' | 'completed' | 'error'
  result: Record<string, unknown> | null
}

type Response = Either<HTTPException, ImportCsvStatus>

/**
 * The CSV import result over HTTP. The dialog depended only on the socket: with the
 * socket down (proxy without upgrade, stuck long-polling) the screen showed
 * neither progress nor summary, and the refused row vanished without warning. This is the
 * client's fallback; the ownership rule is the same as the socket `join`.
 */
@Service()
export default class WorkspaceRowImportCsvStatusUseCase {
  constructor(
    private readonly queue: CsvImportQueueContract,
    private readonly jobResults: JobResultContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: WorkspaceRowImportCsvStatusPayload,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const job = await this.queue.findPayload(payload.jobId)

      const ownsJob =
        job !== null &&
        job.actorUserId === payload.actor.id &&
        job.slug === payload.slug &&
        TenantScope.planeKey(job.workspace?._id) ===
          TenantScope.planeKey(payload.workspaceId)

      if (!ownsJob) {
        return left(
          HTTPException.NotFound(
            t('common.import_not_found'),
            'CSV_IMPORT_NOT_FOUND',
          ),
        )
      }

      const stored = await this.jobResults.read(
        CSV_IMPORT_NAMESPACE,
        payload.jobId,
      )

      if (!stored) return right({ status: 'processing', result: null })

      return right({ status: stored.kind, result: stored.event })
    } catch (error) {
      logger.error(
        { err: error },
        '[workspace/rows > import-csv-status][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_IMPORT_CSV_STATUS_ERROR',
        ),
      )
    }
  }
}
