import type { Actor, BpmSuggestion } from '@lowcodejs/shared'
import { TABLE_TYPE, BpmSuggestionParseValidator } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import BpmnDiagramService from '#extensions/core/tools/bpm-modeler/bpmn-diagram.service'
import type { ParsedDiagram } from '#extensions/core/tools/bpm-modeler/bpmn-diagram.service'
import { BpmProcessRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.repository'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'
import { LlmCompletionContract } from '#services/llm-completion/llm-completion.contract'
import PermissionService from '#services/permission/permission.service'

const SYSTEM = [
  'Você mapeia diagramas BPMN 2.0 para uma plataforma low-code.',
  'Regras:',
  '- userTask vira uma tabela. Se uma tabela existente da lista tiver nome equivalente, use o tableId dela; senão omita tableId (uma nova será criada).',
  '- action: "add" quando a tarefa só cria registros, "edit" quando só altera, "both" quando cria e altera.',
  '- serviceTask e sendTask viram código no método da tabela: kind "email" quando envia e-mail, "notify" quando avisa usuários dentro do sistema, "custom" para qualquer outra integração.',
  '- exclusiveGateway e businessRuleTask não têm config; devolva só bpmnId e enabled.',
  '- enabled false só para elementos que são documentação e não devem gerar nada.',
  'Responda SOMENTE com JSON no formato {"rows":[{"bpmnId":"...","enabled":true,"config":{...}}]}, sem comentários nem markdown.',
].join('\n')

@Service()
export default class BpmModelerProcessSuggestUseCase {
  constructor(
    private readonly tables: TableRepository,
    private readonly llm: LlmCompletionContract,
    private readonly diagram: BpmnDiagramService,
    private readonly processes: BpmProcessRepository,
    private readonly permission: PermissionService,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    actor: Actor,
    id: string,
  ): Promise<Either<HTTPException, BpmSuggestion>> {
    const t = this.i18n.translator(actor.locale)
    try {
      return await this.run(t, actor.id, id)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[bpm-modeler > suggest][error]')
      return left(
        HTTPException.InternalServerError(
          t('ext_core.bpm_suggest_error'),
          'BPM_SUGGEST_ERROR',
        ),
      )
    }
  }

  /** Cuts the JSON out of a response that came with prose or a markdown fence. */
  private extractJson(text: string): string {
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    if (start < 0 || end <= start) return text
    return text.slice(start, end + 1)
  }

  private async run(
    t: Translate,
    actorUserId: string,
    id: string,
  ): Promise<Either<HTTPException, BpmSuggestion>> {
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

    let elements: ParsedDiagram['elements']
    try {
      elements = (await this.diagram.parse(process.xml)).elements
    } catch {
      return left(
        HTTPException.UnprocessableEntity(
          t('ext_core.bpm_xml_invalid'),
          'BPM_XML_INVALID',
        ),
      )
    }

    // The diagram text is the requester's and the answer goes back to them:
    // the catalogue holds only tables they can see (VIEW_TABLE), so neither
    // the provider nor an injected instruction reaches the hidden ones.
    const visible = new Set(
      await this.permission.visibleTableIds({
        actorUserId,
        trashed: false,
      }),
    )
    const tables = await this.tables.listOfType(TABLE_TYPE.TABLE, false)
    const catalogue = tables
      .filter((table) => visible.has(String(table._id)))
      .map((table) => ({
        tableId: String(table._id),
        name: table.name,
        slug: table.slug,
      }))

    const user = JSON.stringify(
      {
        elements: elements.map((element) => ({
          bpmnId: element.id,
          type: element.type,
          name: element.name,
          outgoing: element.outgoing.map((flow) => flow.flowName),
        })),
        tables: catalogue,
      },
      null,
      2,
    )

    const answer = await this.llm.complete({ system: SYSTEM, user })
    if (answer.kind === 'not-configured') {
      return left(
        HTTPException.UnprocessableEntity(
          t('ext_core.ai_not_configured'),
          'AI_NOT_CONFIGURED',
        ),
      )
    }
    if (answer.kind === 'failed') {
      return left(
        HTTPException.BadGateway(
          t('ext_core.llm_request_failed'),
          'LLM_REQUEST_FAILED',
        ),
      )
    }

    try {
      const parsed: unknown = JSON.parse(this.extractJson(answer.text))
      const suggestion = BpmSuggestionParseValidator.parse(parsed)
      const known = new Set(elements.map((element) => element.id))
      suggestion.rows = suggestion.rows.filter((row) => known.has(row.bpmnId))
      // Only the closed fields the prompt asks for go back: free text
      // (`formSchema`, `dmnXml`) could carry whatever the model echoed, and a
      // `tableId` outside the catalogue is not one the requester may pick.
      const offered = new Set(catalogue.map((table) => table.tableId))
      for (const row of suggestion.rows) {
        if (!row.config) continue
        delete row.config.formSchema
        delete row.config.dmnXml
        if (row.config.tableId && !offered.has(row.config.tableId)) {
          delete row.config.tableId
        }
      }
      return right(suggestion)
    } catch (error) {
      logger.error({ err: error }, '[bpm-modeler > suggest][error]')
      return left(
        HTTPException.UnprocessableEntity(
          t('ext_core.llm_invalid_response'),
          'LLM_INVALID_RESPONSE',
        ),
      )
    }
  }
}
