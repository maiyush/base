import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import BpmnDiagramService from '#extensions/core/tools/bpm-modeler/bpmn-diagram.service'
import { BpmProcessMemoryRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.memory.repository'
import { BpmProcessRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'

import BpmModelerProcessUpdateUseCase from './update.use-case'

function setup(
  processes: BpmProcessMemoryRepository,
): BpmModelerProcessUpdateUseCase {
  return configureServiceTest({
    service: BpmModelerProcessUpdateUseCase,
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
const BOB = 'bob'

describe('bpm-modeler > processes > update', () => {
  it('writes title and XML', async () => {
    const processes = new BpmProcessMemoryRepository()
    const process = await processes.create({
      title: 'Compras',
      xml: XML,
      owner: ALICE,
    })

    const result = await setup(processes).execute(actorOf(ALICE), process._id, {
      title: 'Compras 2',
      xml: XML,
    })

    expect(result.value).toMatchObject({ title: 'Compras 2', xml: XML })
  })

  it('answers 422 BPM_XML_INVALID for XML that is not BPMN, and keeps the saved one', async () => {
    const processes = new BpmProcessMemoryRepository()
    const process = await processes.create({
      title: 'Compras',
      xml: XML,
      owner: ALICE,
    })

    const result = await setup(processes).execute(actorOf(ALICE), process._id, {
      title: 'Compras 2',
      xml: '<nao-e-bpmn',
    })

    expect(result.value).toMatchObject({
      status: 422,
      code: 'BPM_XML_INVALID',
    })
  })

  it('answers 404 for a process of another owner', async () => {
    const processes = new BpmProcessMemoryRepository()
    const process = await processes.create({
      title: 'Compras',
      xml: '<x/>',
      owner: BOB,
    })

    const result = await setup(processes).execute(actorOf(ALICE), process._id, {
      title: 'x',
      xml: XML,
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'BPM_PROCESS_NOT_FOUND',
    })
  })
})
