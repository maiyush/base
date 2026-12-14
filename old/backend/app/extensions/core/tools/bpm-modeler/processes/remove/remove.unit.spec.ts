import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { BpmProcessMemoryRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.memory.repository'
import { BpmProcessRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'

import BpmModelerProcessRemoveUseCase from './remove.use-case'

function setup(
  processes: BpmProcessMemoryRepository,
): BpmModelerProcessRemoveUseCase {
  return configureServiceTest({
    service: BpmModelerProcessRemoveUseCase,
    mocks: [provide(BpmProcessRepository, processes)],
  })
}

const ALICE = 'alice'

describe('bpm-modeler > processes > remove', () => {
  it('deletes only what is already in the trash', async () => {
    const processes = new BpmProcessMemoryRepository()
    const process = await processes.create({
      title: 'Compras',
      xml: '<x/>',
      owner: ALICE,
    })

    const live = await setup(processes).execute(actorOf(ALICE), process._id)
    await processes.setTrashedOwned(
      { id: process._id, owner: ALICE },
      true,
      new Date(),
    )
    const trashed = await setup(processes).execute(actorOf(ALICE), process._id)

    expect(live.value).toMatchObject({ status: 404 })
    expect(trashed.value).toMatchObject({ title: 'Compras' })
    expect(await processes.countMatching({ owner: ALICE, trashed: true })).toBe(
      0,
    )
  })
})
