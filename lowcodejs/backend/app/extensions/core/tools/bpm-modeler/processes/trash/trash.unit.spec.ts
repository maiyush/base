import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { BpmProcessMemoryRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.memory.repository'
import { BpmProcessRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'

import BpmModelerProcessTrashUseCase from './trash.use-case'

function setup(
  processes: BpmProcessMemoryRepository,
): BpmModelerProcessTrashUseCase {
  return configureServiceTest({
    service: BpmModelerProcessTrashUseCase,
    mocks: [provide(BpmProcessRepository, processes)],
  })
}

const ALICE = 'alice'
const BOB = 'bob'

describe('bpm-modeler > processes > trash', () => {
  it('sends the live process to the trash', async () => {
    const processes = new BpmProcessMemoryRepository()
    const process = await processes.create({
      title: 'Compras',
      xml: '<x/>',
      owner: ALICE,
    })

    const result = await setup(processes).execute(actorOf(ALICE), process._id)

    expect(result.value).toMatchObject({ trashed: true })
    expect(
      await processes.findOwned({ id: process._id, owner: ALICE }),
    ).toBeNull()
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
