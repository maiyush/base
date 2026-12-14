import type { Actor } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { failureView } from '#extensions/core/tools/installation-import/_shared.job'
import type { ImportJobFailure } from '#extensions/core/tools/installation-import/ir.types'
import { ImportJobRepository } from '#extensions/core/tools/installation-import/repositories/import-job/import-job.repository'
import I18nService from '#services/i18n/i18n.service'

type Report = {
  jobId: string
  status: string
  /** Total of counted failures, which may be larger than `rows.length`. */
  errorCount: number
  /** `true` when the log was truncated; see `MAX_LOGGED_ERRORS` in the executor. */
  truncated: boolean
  rows: ImportJobFailure[]
}

type Response = Either<HTTPException, Report>

/**
 * Report of the rows that failed.
 *
 * Separate from the status because it has another use: the status is polled by the
 * screen while the job runs, and loading hundreds of errors every second would be
 * waste. The report is opened once, at the end.
 */
@Service()
export default class InstallationImportJobReportUseCase {
  constructor(
    private readonly importJobs: ImportJobRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(id: string, actor: Actor): Promise<Response> {
    const t = this.i18n.translator(actor.locale)
    try {
      // A job of another user answers as non-existent, like their plan.
      const job = await this.importJobs.findOwned(id, actor.id)

      if (!job) {
        return left(
          HTTPException.NotFound(
            t('ext_core.import_job_not_found'),
            'IMPORT_JOB_NOT_FOUND',
          ),
        )
      }

      return right({
        jobId: String(job._id),
        status: job.status,
        errorCount: job.errorCount,
        truncated: job.errorCount > job.failures.length,
        rows: job.failures.map(failureView),
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[tools > installation-import][job][report][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'IMPORT_JOB_REPORT_ERROR',
        ),
      )
    }
  }
}
