import type { Actor } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { ImportQueueContract } from '#extensions/core/tools/installation-import/import-queue.contract'
import MongoPlanResolverService from '#extensions/core/tools/installation-import/plan-resolver.service'
import { ImportJobRepository } from '#extensions/core/tools/installation-import/repositories/import-job/import-job.repository'
import I18nService from '#services/i18n/i18n.service'

type Payload = { planId: string; actor: Actor }

type ApplyResponse = {
  jobId: string
  status: string
}

type Response = Either<HTTPException, ApplyResponse>

@Service()
export default class InstallationImportJobStartUseCase {
  constructor(
    private readonly resolver: MongoPlanResolverService,
    private readonly queue: ImportQueueContract,
    private readonly importJobs: ImportJobRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    const resolved = await this.resolver.resolve(
      t,
      payload.planId,
      payload.actor.id,
    )

    if (!resolved) {
      return left(
        HTTPException.NotFound(
          t('ext_core.import_plan_not_found'),
          'IMPORT_PLAN_NOT_FOUND',
        ),
      )
    }

    // Refuses before enqueuing. Letting the job be born to die at the first
    // step would give the operator a job id and a report, when what they
    // need is the list of problems in the response itself.
    if (resolved.issues.length > 0) {
      const errors: Record<string, string> = {}
      for (const issue of resolved.issues) {
        errors[
          `${issue.table}.${issue.field ?? t('ext_core.ii_not_informed')}`
        ] = issue.message
      }

      return left(
        HTTPException.BadRequest(
          t('ext_core.import_plan_invalid'),
          'IMPORT_PLAN_INVALID',
          errors,
        ),
      )
    }

    try {
      const workspace = TenantScope.currentWorkspaceScope()

      const job = await this.importJobs.createQueued({
        planId: payload.planId,
        userId: payload.actor.id,
      })

      const jobId = String(job._id)

      await this.queue.enqueue({
        jobId,
        planId: payload.planId,
        actorUserId: payload.actor.id,
        // The language saved on the account, the job's one (`i18n.md` §3).
        locale: payload.actor.locale,
        workspace,
      })

      return right({ jobId, status: 'queued' })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[tools > installation-import][apply][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'IMPORT_APPLY_ERROR',
        ),
      )
    }
  }
}
