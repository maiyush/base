import type { Actor } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { JobStatusResponse } from '#extensions/core/tools/generate-test-data/generate-test-data.types'
import { GenerationJobRegistryContract } from '#extensions/core/tools/generate-test-data/generation-job-registry.contract'
import I18nService from '#services/i18n/i18n.service'

@Service()
export default class GenerateTestDataTestDataStatusUseCase {
  constructor(
    private readonly registry: GenerationJobRegistryContract,
    private readonly i18n: I18nService,
  ) {}

  /**
   * The progress of a job, only for whoever fired it and in the same plane. A job of
   * another user or of another environment answers as non-existent: the `jobId`
   * does not become an oracle.
   */
  async execute(input: {
    readonly jobId: string
    readonly actor: Actor
  }): Promise<Either<HTTPException, JobStatusResponse>> {
    const t = this.i18n.translator(input.actor.locale)
    try {
      const job = await this.registry.getJob(input.jobId)
      const visible =
        job &&
        job.owner === input.actor.id &&
        job.workspace === TenantScope.currentWorkspaceId()

      if (!job || !visible) {
        return left(
          HTTPException.NotFound(
            t('ext_core.test_data_job_not_found'),
            'JOB_NOT_FOUND',
          ),
        )
      }

      let percentage = 0
      if (job.total > 0) {
        percentage = Math.round((job.processed / job.total) * 100)
      }

      return right({
        jobId: input.jobId,
        status: job.status,
        processed: job.processed,
        total: job.total,
        percentage,
        error: job.error,
      })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[generate-test-data > status][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'GENERATE_TEST_DATA_ERROR',
        ),
      )
    }
  }
}
