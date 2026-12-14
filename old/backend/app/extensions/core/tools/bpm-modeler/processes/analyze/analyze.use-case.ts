import type { Actor } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import BpmnDiagramService from '#extensions/core/tools/bpm-modeler/bpmn-diagram.service'
import type { DiagramDiff } from '#extensions/core/tools/bpm-modeler/bpmn-diagram.service'
import { BpmProcessDiagramBase } from '#extensions/core/tools/bpm-modeler/processes/_shared.bpm-process-diagram.base'
import { BpmProcessRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.repository'
import I18nService from '#services/i18n/i18n.service'

export type AnalyzeResult = DiagramDiff

@Service()
export default class BpmModelerProcessAnalyzeUseCase extends BpmProcessDiagramBase {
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
  ): Promise<Either<HTTPException, AnalyzeResult>> {
    const t = this.i18n.translator(actor.locale)
    try {
      const loaded = await this.loadParsed(t, actor.id, id)
      if (loaded.isLeft()) return left(loaded.value)
      const { process, diagram } = loaded.value

      return right(
        this.diagram.diff(diagram.elements, process.elements, (elementId) =>
          this.diagram.upstreamUserTask(diagram, elementId),
        ),
      )
    } catch (error) {
      logger.error({ err: error }, '[bpm-modeler > analyze][error]')
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      return left(
        HTTPException.InternalServerError(
          t('ext_core.bpm_analyze_error'),
          'BPM_ANALYZE_ERROR',
        ),
      )
    }
  }
}
