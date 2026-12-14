import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import MongoConnectionStoreService from '#extensions/core/tools/installation-import/connection-store.service'
import { ImportConnectionMemoryRepository } from '#extensions/core/tools/installation-import/repositories/import-connection/import-connection.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  connectionStore,
  saveConnection,
} from '#tests/installation-import-fixtures'

import InstallationImportConnectionListUseCase from './list.use-case'

describe('installation-import > connections > list', () => {
  it('lists only the connections of the actor', async () => {
    const store = connectionStore(new ImportConnectionMemoryRepository())
    await saveConnection(store, 'Minha', 'actor-1')
    await saveConnection(store, 'Alheia', 'actor-2')
    const useCase = configureServiceTest({
      service: InstallationImportConnectionListUseCase,
      mocks: [provide(MongoConnectionStoreService, store)],
    })

    const result = await useCase.execute(actorOf('actor-1'))

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.data.map((connection) => connection.name)).toEqual([
      'Minha',
    ])
  })
})
