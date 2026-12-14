import type { Actor } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { MigrationPlanView } from '#extensions/core/tools/installation-import/plan.types'
import { ImportPlanRepository } from '#extensions/core/tools/installation-import/repositories/import-plan/import-plan.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, MigrationPlanView>

@Service()
export default class InstallationImportPlanShowUseCase {
  constructor(
    private readonly store: ImportPlanRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(id: string, actor: Actor): Promise<Response> {
    const t = this.i18n.translator(actor.locale)
    try {
      const plan = await this.store.view(id, actor.id)

      if (!plan) {
        return left(
          HTTPException.NotFound(
            t('ext_core.import_plan_not_found'),
            'IMPORT_PLAN_NOT_FOUND',
          ),
        )
      }

      return right(plan)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[tools > installation-import][plan][show][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'IMPORT_PLAN_SHOW_ERROR',
        ),
      )
    }
  }
}
