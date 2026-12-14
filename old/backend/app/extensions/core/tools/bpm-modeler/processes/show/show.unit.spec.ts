import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { BpmProcessMemoryRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.memory.repository'
import { BpmProcessRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'

import BpmModelerProcessShowUseCase from './show.use-case'

function setup(
  processes: BpmProcessMemoryRepository,
): BpmModelerProcessShowUseCase {
  return configureServiceTest({
    service: BpmModelerProcessShowUseCase,
    mocks: [provide(BpmProcessRepository, processes)],
  })
}

const ALICE = 'alice'
const BOB = 'bob'

describe('bpm-modeler > processes > show', () => {
  it('answers the actor process with the XML', async () => {
    const processes = new BpmProcessMemoryRepository()
    const process = await processes.create({
      title: 'Compras',
      xml: '<x/>',
      owner: ALICE,
    })

    const result = await setup(processes).execute(actorOf(ALICE), process._id)

    expect(result.value).toMatchObject({ title: 'Compras', xml: '<x/>' })
  })

  it('answers 404 for a process of another owner', async () => {
    const processes = new BpmProcessMemoryRepository()
    const process = await processes.create({
      title: 'Compras',
      xml: '<x/>',
      owner: BOB,
    })

    const result = await setup(processes).execute(actorOf(ALICE), process._id)

    expect(result.value).toMatchObject({
      status: 404,
      code: 'BPM_PROCESS_NOT_FOUND',
    })
  })
})
