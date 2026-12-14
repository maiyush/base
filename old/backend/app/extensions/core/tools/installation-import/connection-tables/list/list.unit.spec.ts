import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import MongoConnectionStoreService from '#extensions/core/tools/installation-import/connection-store.service'
import { IntrospectionContract } from '#extensions/core/tools/installation-import/introspection.contract'
import type {
  SourceDescriptor,
  SourceTableSummary,
} from '#extensions/core/tools/installation-import/ir.types'
import { ImportConnectionMemoryRepository } from '#extensions/core/tools/installation-import/repositories/import-connection/import-connection.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  connectionStore,
  saveConnection,
} from '#tests/installation-import-fixtures'

import InstallationImportConnectionTableListUseCase from './list.use-case'

const CUSTOMERS: SourceTableSummary = {
  id: 't1',
  name: 'Clientes',
  slug: 'clientes',
  description: null,
  collection: 'clientes',
  fieldCount: 3,
  rowCount: 10,
}

/** The legacy source is read over the network: answered at its contract. */
function setup(listTables: () => Promise<SourceTableSummary[]>): {
  readonly store: MongoConnectionStoreService
  readonly asked: SourceDescriptor[]
  readonly useCase: InstallationImportConnectionTableListUseCase
} {
  const store = connectionStore(new ImportConnectionMemoryRepository())
  const asked: SourceDescriptor[] = []
  return {
    store,
    asked,
    useCase: configureServiceTest({
      service: InstallationImportConnectionTableListUseCase,
      mocks: [
        provide(MongoConnectionStoreService, store),
        provide(IntrospectionContract, {
          listTables: (_t: unknown, source: SourceDescriptor) => {
            asked.push(source)
            return listTables()
          },
        }),
      ],
    }),
  }
}

describe('installation-import > connection-tables > list', () => {
  it('lists the tables of the source the actor saved', async () => {
    const { store, asked, useCase } = setup(async () => [CUSTOMERS])
    const connection = await saveConnection(store, 'Minha', 'actor-1')

    const result = await useCase.execute(connection._id, actorOf('actor-1'))

    expect(result.value).toEqual({ data: [CUSTOMERS] })
    expect(asked.map((source) => source.url)).toEqual([
      'mongodb://legacy:27017',
    ])
  })

  it('answers 404 IMPORT_CONNECTION_NOT_FOUND for the connection of another owner', async () => {
    const { store, asked, useCase } = setup(async () => [CUSTOMERS])
    const connection = await saveConnection(store, 'Alheia', 'actor-2')

    const result = await useCase.execute(connection._id, actorOf('actor-1'))

    expect(result.value).toMatchObject({
      status: 404,
      code: 'IMPORT_CONNECTION_NOT_FOUND',
    })
    expect(asked).toEqual([])
  })

  it('answers 400 IMPORT_INTROSPECTION_FAILED when the source cannot be read', async () => {
    const { store, useCase } = setup(async () => {
      throw new Error('ECONNREFUSED')
    })
    const connection = await saveConnection(store, 'Minha', 'actor-1')

    const result = await useCase.execute(connection._id, actorOf('actor-1'))

    expect(result.value).toMatchObject({
      status: 400,
      code: 'IMPORT_INTROSPECTION_FAILED',
    })
  })
})
