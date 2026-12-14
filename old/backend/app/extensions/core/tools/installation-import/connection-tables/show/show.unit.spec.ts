import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import MongoConnectionStoreService from '#extensions/core/tools/installation-import/connection-store.service'
import { IntrospectionContract } from '#extensions/core/tools/installation-import/introspection.contract'
import type { SourceTable } from '#extensions/core/tools/installation-import/ir.types'
import { ImportConnectionMemoryRepository } from '#extensions/core/tools/installation-import/repositories/import-connection/import-connection.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  connectionStore,
  saveConnection,
} from '#tests/installation-import-fixtures'

import InstallationImportConnectionTableShowUseCase from './show.use-case'

const CUSTOMERS: SourceTable = {
  id: 't1',
  name: 'Clientes',
  slug: 'clientes',
  description: null,
  collection: 'clientes',
  fieldCount: 0,
  rowCount: 0,
  fields: [],
  samples: [],
}

/** The legacy source is read over the network: answered at its contract. */
function setup(describeTable: () => Promise<SourceTable | null>): {
  readonly store: MongoConnectionStoreService
  readonly useCase: InstallationImportConnectionTableShowUseCase
} {
  const store = connectionStore(new ImportConnectionMemoryRepository())
  return {
    store,
    useCase: configureServiceTest({
      service: InstallationImportConnectionTableShowUseCase,
      mocks: [
        provide(MongoConnectionStoreService, store),
        provide(IntrospectionContract, { describeTable }),
      ],
    }),
  }
}

async function showIn(
  world: ReturnType<typeof setup>,
  owner: string,
): ReturnType<InstallationImportConnectionTableShowUseCase['execute']> {
  const connection = await saveConnection(world.store, 'Origem', owner)
  return world.useCase.execute({
    connectionId: connection._id,
    table: 't1',
    sampleSize: 5,
    actor: actorOf('actor-1'),
  })
}

describe('installation-import > connection-tables > show', () => {
  it('describes the source table with its samples', async () => {
    const result = await showIn(
      setup(async () => CUSTOMERS),
      'actor-1',
    )

    expect(result.value).toEqual(CUSTOMERS)
  })

  it('answers 404 IMPORT_CONNECTION_NOT_FOUND for the connection of another owner', async () => {
    const result = await showIn(
      setup(async () => CUSTOMERS),
      'actor-2',
    )

    expect(result.value).toMatchObject({
      status: 404,
      code: 'IMPORT_CONNECTION_NOT_FOUND',
    })
  })

  it('answers 404 IMPORT_SOURCE_TABLE_NOT_FOUND for a table the source lacks', async () => {
    const result = await showIn(
      setup(async () => null),
      'actor-1',
    )

    expect(result.value).toMatchObject({
      status: 404,
      code: 'IMPORT_SOURCE_TABLE_NOT_FOUND',
    })
  })

  it('answers 400 IMPORT_INTROSPECTION_FAILED when the source cannot be read', async () => {
    const result = await showIn(
      setup(async () => {
        throw new Error('ECONNREFUSED')
      }),
      'actor-1',
    )

    expect(result.value).toMatchObject({
      status: 400,
      code: 'IMPORT_INTROSPECTION_FAILED',
    })
  })
})
