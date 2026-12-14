import type { Actor } from '@lowcodejs/shared'
import { TABLE_PERMISSION } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { GenerateTestDataPayload } from '#extensions/core/tools/generate-test-data/generate-test-data.types'
import { tableIdDenialException } from '#extensions/core/tools/generate-test-data/test-data/_shared.test-data-refusal'
import TestDataEstimateService from '#extensions/core/tools/generate-test-data/test-data-estimate.service'
import { type TestDataEstimate } from '#extensions/core/tools/generate-test-data/test-data-estimate.service'
import I18nService from '#services/i18n/i18n.service'
import PermissionService from '#services/permission/permission.service'

@Service()
export default class GenerateTestDataTestDataEstimateUseCase {
  constructor(
    private readonly estimateService: TestDataEstimateService,
    private readonly permission: PermissionService,
    private readonly i18n: I18nService,
  ) {}

  /**
   * Estimate (bytes/row, how much will be real x simulated, impact warnings)
   * shown to the user BEFORE firing the generation.
   */
  async execute(
    payload: GenerateTestDataPayload,
    actor: Actor,
  ): Promise<Either<HTTPException, TestDataEstimate>> {
    const t = this.i18n.translator(actor.locale)
    try {
      // The same guard as the generation: without it the estimate answered the shape of
      // any table of the environment by `_id`, including those the actor does not even see.
      const access = await this.permission.accessToTableId({
        tableId: payload.tableId,
        requiredPermission: TABLE_PERMISSION.CREATE_ROW,
        userId: actor.id,
        httpMethod: 'POST',
      })
      if (access.isLeft()) return left(tableIdDenialException(t, access.value))
      const table = access.value

      return right(
        this.estimateService.buildEstimate(t, table, payload.quantity),
      )
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[generate-test-data > estimate][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'GENERATE_TEST_DATA_ERROR',
        ),
      )
    }
  }
}
