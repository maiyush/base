import type { Actor, BpmProcessBodyPayload } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { PublishedBpmProcess } from '#extensions/core/tools/bpm-modeler/bpm-process.types'
import BpmnDiagramService from '#extensions/core/tools/bpm-modeler/bpmn-diagram.service'
import { BpmProcessDiagramBase } from '#extensions/core/tools/bpm-modeler/processes/_shared.bpm-process-diagram.base'
import { BpmProcessRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.repository'
import I18nService from '#services/i18n/i18n.service'

type Result<T> = Either<HTTPException, T>

@Service()
export default class BpmModelerProcessUpdateUseCase extends BpmProcessDiagramBase {
  constructor(
    diagram: BpmnDiagramService,
    processes: BpmProcessRepository,
    private readonly i18n: I18nService,
  ) {
    super(diagram, processes)
  }

  async execute(
    actor: Actor,
    id: string,
    payload: BpmProcessBodyPayload,
  ): Promise<Result<PublishedBpmProcess>> {
    const t = this.i18n.translator(actor.locale)
    try {
      const valid = await this.ensureValidXml(t, payload.xml)
      if (valid.isLeft()) return left(valid.value)
      const process = await this.processes.updateOwned(
        { id, owner: actor.id },
        payload,
      )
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
      logger.error({ err: error }, '[bpm-modeler > update][error]')
      return left(
        HTTPException.InternalServerError(
          t('ext_core.bpm_process_update_error'),
          'BPM_PROCESS_UPDATE_ERROR',
        ),
      )
    }
  }
}
