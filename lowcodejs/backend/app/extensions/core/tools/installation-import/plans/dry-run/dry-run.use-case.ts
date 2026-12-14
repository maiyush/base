import type { Actor } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import HTTPException from '#exceptions/http.exception'
import type { DryRunReport } from '#extensions/core/tools/installation-import/dry-run.service'
import ImportDryRunService from '#extensions/core/tools/installation-import/dry-run.service'
import I18nService from '#services/i18n/i18n.service'

type Payload = { planId: string; actor: Actor; limit: number }
type Response = Either<HTTPException, DryRunReport>

@Service()
export default class InstallationImportPlanDryRunUseCase {
  constructor(
    private readonly dryRun: ImportDryRunService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const report = await this.dryRun.run(
        t,
        payload.planId,
        payload.actor.id,
        payload.limit,
      )

      if (!report) {
        return left(
          HTTPException.NotFound(
            t('ext_core.import_plan_not_found'),
            'IMPORT_PLAN_NOT_FOUND',
          ),
        )
      }

      // A plan with a structural problem comes back 200 with `issues` filled, and not
      // an error: the operator needs to see the list to fix the mapping. What
      // really refuses is the apply.
      return right(report)
    } catch (error) {
      logger.error(
        { err: error },
        '[tools > installation-import][dry-run][error]',
      )
      return left(
        HTTPException.BadRequest(
          t('ext_core.import_dry_run_failed'),
          'IMPORT_DRY_RUN_FAILED',
        ),
      )
    }
  }
}
