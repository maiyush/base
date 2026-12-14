import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import BpmnDiagramService from '#extensions/core/tools/bpm-modeler/bpmn-diagram.service'
import { BpmProcessMemoryRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.memory.repository'
import { BpmProcessRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'

import BpmModelerProcessCreateUseCase from './create.use-case'

function setup(
  processes: BpmProcessMemoryRepository,
): BpmModelerProcessCreateUseCase {
  return configureServiceTest({
    service: BpmModelerProcessCreateUseCase,
    mocks: [
      provide(BpmProcessRepository, processes),
      provide(
        BpmnDiagramService,
        configureServiceTest({ service: BpmnDiagramService }),
      ),
    ],
  })
}

/** The smallest XML that opens as BPMN 2.0. */
const XML = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="Defs_1" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Proc_1" isExecutable="false">
    <bpmn:startEvent id="Start_1" />
  </bpmn:process>
</bpmn:definitions>`

const ALICE = 'alice'

describe('bpm-modeler > processes > create', () => {
  it('creates the process owned by the actor', async () => {
    const processes = new BpmProcessMemoryRepository()

    const result = await setup(processes).execute(actorOf(ALICE), {
      title: 'Compras',
      xml: XML,
    })

    expect(result.value).toMatchObject({
      title: 'Compras',
      owner: ALICE,
      elements: [],
    })
    expect(
      await processes.countMatching({ owner: ALICE, trashed: false }),
    ).toBe(1)
  })

  it('answers 422 BPM_XML_INVALID for XML that is not BPMN, and creates nothing', async () => {
    const processes = new BpmProcessMemoryRepository()

    const result = await setup(processes).execute(actorOf(ALICE), {
      title: 'Quebrado',
      xml: '<nao-e-bpmn',
    })

    expect(result.value).toMatchObject({
      status: 422,
      code: 'BPM_XML_INVALID',
    })
    expect(
      await processes.countMatching({ owner: ALICE, trashed: false }),
    ).toBe(0)
  })
})
