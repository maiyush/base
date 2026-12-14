import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { BpmProcessMemoryRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.memory.repository'
import { BpmProcessRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.repository'
import SearchService from '#services/search/search.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'

import BpmModelerProcessListUseCase from './list.use-case'

function setup(
  processes: BpmProcessMemoryRepository,
): BpmModelerProcessListUseCase {
  return configureServiceTest({
    service: BpmModelerProcessListUseCase,
    mocks: [
      provide(BpmProcessRepository, processes),
      provide(SearchService, {
        normalize: (text: string): string => text,
      }),
    ],
  })
}

const ALICE = 'alice'
const BOB = 'bob'

describe('bpm-modeler > processes > list', () => {
  it('pages the actor live processes without the XML', async () => {
    const processes = new BpmProcessMemoryRepository()
    await processes.create({ title: 'Vendas', xml: '<x/>', owner: ALICE })
    await processes.create({ title: 'Compras', xml: '<x/>', owner: ALICE })
    await processes.create({ title: 'Alheio', xml: '<x/>', owner: BOB })

    const result = await setup(processes).execute(actorOf(ALICE), {
      page: 1,
      perPage: 10,
      'order-title': 'asc',
    })

    expect(result.value).toMatchObject({
      meta: { total: 2 },
      data: [
        { title: 'Compras', xml: '' },
        { title: 'Vendas', xml: '' },
      ],
    })
  })
})
