import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import type { BpmElement } from '#extensions/core/tools/bpm-modeler/bpm-process.types'
import BpmnDiagramService from '#extensions/core/tools/bpm-modeler/bpmn-diagram.service'
import { BpmProcessMemoryRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.memory.repository'
import { BpmProcessRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'

import BpmModelerProcessAnalyzeUseCase from './analyze.use-case'

const ALICE = 'alice'

/** start -> userTask "Pedido" -> serviceTask "Avisar" -> end */
const XML = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="Defs_1" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Proc_1" isExecutable="false">
    <bpmn:startEvent id="Start_1"><bpmn:outgoing>F1</bpmn:outgoing></bpmn:startEvent>
    <bpmn:userTask id="Task_1" name="Pedido"><bpmn:incoming>F1</bpmn:incoming><bpmn:outgoing>F2</bpmn:outgoing></bpmn:userTask>
    <bpmn:serviceTask id="Svc_1" name="Avisar"><bpmn:incoming>F2</bpmn:incoming><bpmn:outgoing>F3</bpmn:outgoing></bpmn:serviceTask>
    <bpmn:endEvent id="End_1"><bpmn:incoming>F3</bpmn:incoming></bpmn:endEvent>
    <bpmn:sequenceFlow id="F1" sourceRef="Start_1" targetRef="Task_1" />
    <bpmn:sequenceFlow id="F2" sourceRef="Task_1" targetRef="Svc_1" />
    <bpmn:sequenceFlow id="F3" sourceRef="Svc_1" targetRef="End_1" />
  </bpmn:process>
</bpmn:definitions>`

/** A mapped element as the mapping screen stores it. */
function stored(bpmnId: string, name: string): BpmElement {
  return {
    bpmnId,
    type: 'userTask',
    name,
    enabled: true,
    config: {
      tableId: null,
      tableSlug: null,
      action: null,
      formSchema: null,
      kind: null,
      sourceBpmnId: null,
      dmnXml: null,
    },
    methodKey: null,
    mappedAt: null,
  }
}

/** The real diagram service (pure, `bpmn-moddle`) over the memory processes. */
function setup(
  processes: BpmProcessMemoryRepository,
): BpmModelerProcessAnalyzeUseCase {
  return configureServiceTest({
    service: BpmModelerProcessAnalyzeUseCase,
    mocks: [
      provide(BpmProcessRepository, processes),
      provide(
        BpmnDiagramService,
        configureServiceTest({ service: BpmnDiagramService }),
      ),
    ],
  })
}

describe('bpm-modeler > processes > analyze', () => {
  it('compares the diagram with the stored elements', async () => {
    const processes = new BpmProcessMemoryRepository()
    const process = await processes.create({
      title: 'Compras',
      xml: XML,
      owner: ALICE,
    })
    await processes.saveElements(process._id, [
      stored('Task_1', 'Pedido antigo'),
      stored('Task_sumida', 'Sumiu'),
    ])

    const result = await setup(processes).execute(actorOf(ALICE), process._id)

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    const states = Object.fromEntries(
      result.value.rows.map((row) => [row.bpmnId, row.state]),
    )
    expect(states).toEqual({
      Task_1: 'changed',
      Svc_1: 'new',
      Task_sumida: 'missing',
    })
    expect(
      result.value.rows.find((row) => row.bpmnId === 'Svc_1')?.sourceBpmnId,
    ).toBe('Task_1')
    expect(result.value.unmapped.map((element) => element.bpmnId)).toEqual([
      'Svc_1',
    ])
  })

  it('answers 404 for a process of another owner', async () => {
    const processes = new BpmProcessMemoryRepository()
    const process = await processes.create({
      title: 'Compras',
      xml: XML,
      owner: 'bob',
    })

    const result = await setup(processes).execute(actorOf(ALICE), process._id)

    expect(result.value).toMatchObject({
      status: 404,
      code: 'BPM_PROCESS_NOT_FOUND',
    })
  })

  it('answers 422 when the stored XML does not parse', async () => {
    const processes = new BpmProcessMemoryRepository()
    const process = await processes.create({
      title: 'Compras',
      xml: '<nao-e-bpmn',
      owner: ALICE,
    })

    const result = await setup(processes).execute(actorOf(ALICE), process._id)

    expect(result.value).toMatchObject({
      status: 422,
      code: 'BPM_XML_INVALID',
    })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const failing = new (class extends BpmProcessMemoryRepository {
      override findOwnedDiagram(): Promise<never> {
        return Promise.reject(new Error('mongo down'))
      }
    })()

    const result = await setup(failing).execute(actorOf(ALICE), 'p-1')

    expect(result.value).toMatchObject({
      status: 500,
      code: 'BPM_ANALYZE_ERROR',
    })
  })
})
