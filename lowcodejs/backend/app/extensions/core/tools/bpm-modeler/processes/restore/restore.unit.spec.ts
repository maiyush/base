import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { BpmProcessMemoryRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.memory.repository'
import { BpmProcessRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'

import BpmModelerProcessRestoreUseCase from './restore.use-case'

function setup(
  processes: BpmProcessMemoryRepository,
): BpmModelerProcessRestoreUseCase {
  return configureServiceTest({
    service: BpmModelerProcessRestoreUseCase,
    mocks: [provide(BpmProcessRepository, processes)],
  })
}

const ALICE = 'alice'
const BOB = 'bob'

describe('bpm-modeler > processes > restore', () => {
  it('brings the trashed process back', async () => {
    const processes = new BpmProcessMemoryRepository()
    const process = await processes.create({
      title: 'Compras',
      xml: '<x/>',
      owner: ALICE,
    })
    await processes.setTrashedOwned(
      { id: process._id, owner: ALICE },
      true,
      new Date(),
    )

    const result = await setup(processes).execute(actorOf(ALICE), process._id)

    expect(result.value).toMatchObject({ trashed: false, trashedAt: null })
  })

  it('answers 404 for a process of another owner', async () => {
    const processes = new BpmProcessMemoryRepository()
    const process = await processes.create({
      title: 'Compras',
      xml: '<x/>',
      owner: BOB,
    })
    await processes.setTrashedOwned(
      { id: process._id, owner: BOB },
      true,
      new Date(),
    )

    const result = await setup(processes).execute(actorOf(ALICE), process._id)

    expect(result.value).toMatchObject({
      status: 404,
      code: 'BPM_PROCESS_NOT_FOUND',
    })
  })
})
