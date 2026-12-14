import type { Actor } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { PublishedBpmProcess } from '#extensions/core/tools/bpm-modeler/bpm-process.types'
import { BpmProcessRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.repository'
import I18nService from '#services/i18n/i18n.service'

type Result<T> = Either<HTTPException, T>

@Service()
export default class BpmModelerProcessRemoveUseCase {
  constructor(
    private readonly processes: BpmProcessRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    actor: Actor,
    id: string,
  ): Promise<Result<PublishedBpmProcess>> {
    const t = this.i18n.translator(actor.locale)
    try {
      // Permanent deletion: only what is already in the trash, as with tables.
      const process = await this.processes.deleteTrashedOwned({
        id,
        owner: actor.id,
      })
      if (!process) {
        return left(
          HTTPException.NotFound(
            t('ext_core.bpm_process_not_found'),
            'BPM_PROCESS_NOT_FOUND',
          ),
        )
      }
      return right(process)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[bpm-modeler > remove][error]')
      return left(
        HTTPException.InternalServerError(
          t('ext_core.bpm_process_delete_error'),
          'BPM_PROCESS_DELETE_ERROR',
        ),
      )
    }
  }
}
