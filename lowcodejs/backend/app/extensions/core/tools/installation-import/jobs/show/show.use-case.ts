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

type JobView = {
  _id: string
  planId: string
  status: string
  phase: string
  currentTable: string | null
  processed: number
  total: number
  imported: number
  tablesCreated: string[]
  fieldsCreated: string[]
  errorCount: number
  errors: ImportJobFailure[]
  startedAt: string | null
  finishedAt: string | null
}

type Response = Either<HTTPException, JobView>

/** How many failures the status carries. The full report has its own route. */
const STATUS_ERROR_PREVIEW = 20

@Service()
export default class InstallationImportJobShowUseCase {
  constructor(
    private readonly importJobs: ImportJobRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(id: string, actor: Actor): Promise<Response> {
    const t = this.i18n.translator(actor.locale)
    try {
      // `ImportJob` is `scoped: true` (see `import-job.model.ts`), and
      // it is the one that injects the environment filter into this query. A job of another
      // environment does not show up here, and the 404 below is what the caller sees.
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

      const errors = job.failures
        .slice(0, STATUS_ERROR_PREVIEW)
        .map(failureView)

      return right({
        _id: String(job._id),
        planId: String(job.planId),
        status: job.status,
        phase: job.phase,
        currentTable: job.currentTable ?? null,
        processed: job.processed,
        total: job.total,
        imported: job.imported,
        tablesCreated: job.tablesCreated,
        fieldsCreated: job.fieldsCreated,
        errorCount: job.errorCount,
        errors,
        startedAt: job.startedAt?.toISOString() ?? null,
        finishedAt: job.finishedAt?.toISOString() ?? null,
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[tools > installation-import][job][show][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'IMPORT_JOB_SHOW_ERROR',
        ),
      )
    }
  }
}
