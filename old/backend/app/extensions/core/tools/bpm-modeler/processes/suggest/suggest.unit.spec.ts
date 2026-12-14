import { configureServiceTest } from 'fastify-decorators/testing'
import { beforeEach, describe, expect, it } from 'vitest'

import BpmnDiagramService from '#extensions/core/tools/bpm-modeler/bpmn-diagram.service'
import { BpmProcessMemoryRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.memory.repository'
import { BpmProcessRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { LlmCompletionContract } from '#services/llm-completion/llm-completion.contract'
import { LlmCompletionFake } from '#services/llm-completion/llm-completion.fake'
import PermissionService from '#services/permission/permission.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'

import BpmModelerProcessSuggestUseCase from './suggest.use-case'

const VISIBLE_ID = '64b000000000000000000001'
const HIDDEN_ID = '64b000000000000000000002'

/**
 * The suggestion prompt carried every table of the workspace and
 * the model's free-form answer went back to the requester, so an instruction
 * in an element name could read hidden tables back.
 */
describe('bpm-modeler > suggest', () => {
  let processes: BpmProcessMemoryRepository
  let processId = ''

  beforeEach(async () => {
    processes = new BpmProcessMemoryRepository()
    const process = await processes.create({
      title: 'Pedidos',
      xml: '<x/>',
      owner: 'actor',
    })
    processId = process._id
  })

  function suggestWith(answer: unknown): {
    useCase: BpmModelerProcessSuggestUseCase
    llm: LlmCompletionFake
  } {
    const llm = LlmCompletionFake.answering(JSON.stringify(answer))
    const useCase = configureServiceTest({
      service: BpmModelerProcessSuggestUseCase,
      mocks: [
        provide(LlmCompletionContract, llm),
        provide(PermissionService, {
          visibleTableIds: () => Promise.resolve([VISIBLE_ID]),
        }),
        provide(TableRepository, {
          listOfType: () =>
            Promise.resolve([
              { _id: VISIBLE_ID, name: 'Pedidos', slug: 'pedidos' },
              { _id: HIDDEN_ID, name: 'Salarios', slug: 'salarios' },
            ]),
        }),
        provide(BpmnDiagramService, {
          parse: () =>
            Promise.resolve({
              elements: [
                {
                  id: 'Task_1',
                  type: 'userTask',
                  name: 'Pedidos',
                  incoming: [],
                  outgoing: [],
                },
              ],
            }),
        }),
        provide(BpmProcessRepository, processes),
      ],
    })
    return { useCase, llm }
  }

  it('sends only visible tables and returns only closed fields', async () => {
    const { useCase, llm } = suggestWith({
      rows: [
        {
          bpmnId: 'Task_1',
          config: {
            tableId: HIDDEN_ID,
            formSchema: { leaked: 'salarios' },
            dmnXml: '<salarios/>',
            action: 'add',
          },
        },
      ],
    })

    const result = await useCase.execute(actorOf('actor'), processId)

    expect(llm.asked.map((input) => input.user).join('')).toContain('pedidos')
    expect(llm.asked.map((input) => input.user).join('')).not.toContain(
      'salarios',
    )
    expect(result.isRight()).toBe(true)
    if (!result.isRight()) return
    const config = result.value.rows[0]?.config
    expect(config?.action).toBe('add')
    expect(config?.tableId).toBeUndefined()
    expect(config?.formSchema).toBeUndefined()
    expect(config?.dmnXml).toBeUndefined()
  })

  it('keeps a tableId the requester can see', async () => {
    const { useCase } = suggestWith({
      rows: [{ bpmnId: 'Task_1', config: { tableId: VISIBLE_ID } }],
    })

    const result = await useCase.execute(actorOf('actor'), processId)

    expect(result.isRight()).toBe(true)
    if (!result.isRight()) return
    expect(result.value.rows[0]?.config?.tableId).toBe(VISIBLE_ID)
  })
})
