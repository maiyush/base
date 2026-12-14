import type { Either } from '#core/either'
import { left, right } from '#core/either'
import type { Translate } from '#core/i18n'
import HTTPException from '#exceptions/http.exception'
import type BpmnDiagramService from '#extensions/core/tools/bpm-modeler/bpmn-diagram.service'
import type { ParsedDiagram } from '#extensions/core/tools/bpm-modeler/bpmn-diagram.service'
import type {
  BpmProcessRepository,
  BpmProcessDiagram,
} from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.repository'

type Result<T> = Either<HTTPException, T>

/**
 * What analyze and apply share: the owner's live process and its diagram
 * parsed, with the same 404 and 422 (`backend.md` §3, template method base).
 */
export abstract class BpmProcessDiagramBase {
  constructor(
    protected readonly diagram: BpmnDiagramService,
    protected readonly processes: BpmProcessRepository,
  ) {}

  protected async parse(
    t: Translate,
    xml: string,
  ): Promise<Result<ParsedDiagram>> {
    try {
      return right(await this.diagram.parse(xml))
    } catch (error) {
      let detail = ''
      if (error instanceof Error) detail = `: ${error.message}`
      return left(
        HTTPException.UnprocessableEntity(
          t({ key: 'ext_core.bpm_xml_invalid_detail', params: { detail } }),
          'BPM_XML_INVALID',
        ),
      )
    }
  }

  /**
   * The saved XML must open as BPMN 2.0: analyze and apply refused (422) what
   * save had accepted (audit 2026-10-26). Empty is the freshly created
   * process, with no diagram yet.
   */
  protected async ensureValidXml(
    t: Translate,
    xml: string | undefined,
  ): Promise<Result<null>> {
    if (!xml) return right(null)
    const parsed = await this.parse(t, xml)
    if (parsed.isLeft()) return left(parsed.value)
    return right(null)
  }

  /**
   * The owner's live process, and its parsed diagram: 404 without a process,
   * 422 (with the moddle detail) with invalid XML.
   */
  protected async loadParsed(
    t: Translate,
    actorUserId: string,
    id: string,
  ): Promise<
    Result<{
      process: BpmProcessDiagram
      diagram: ParsedDiagram
    }>
  > {
    const process = await this.processes.findOwnedDiagram({
      id,
      owner: actorUserId,
    })
    if (!process) {
      return left(
        HTTPException.NotFound(
          t('ext_core.bpm_process_not_found'),
          'BPM_PROCESS_NOT_FOUND',
        ),
      )
    }

    const parsed = await this.parse(t, process.xml)
    if (parsed.isLeft()) return left(parsed.value)
    return right({ process, diagram: parsed.value })
  }
}
