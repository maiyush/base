import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import MongoConnectionStoreService from '#extensions/core/tools/installation-import/connection-store.service'
import type { SourceCapabilities } from '#extensions/core/tools/installation-import/ir.types'
import { ImportConnectionMemoryRepository } from '#extensions/core/tools/installation-import/repositories/import-connection/import-connection.memory.repository'
import MongoVersionDetectService from '#extensions/core/tools/installation-import/version-detect.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  connectionStore,
  MONGO_SOURCE,
} from '#tests/installation-import-fixtures'

import InstallationImportConnectionCreateUseCase from './create.use-case'

const BODY = {
  name: 'Instalacao antiga',
  url: 'mongodb://user:secret@legacy:27017',
  systemDatabase: 'lowcodejs',
  actor: actorOf('actor-1'),
}

/** The connection store real over memory; the source answers at its boundary. */
function setup(detect: () => Promise<SourceCapabilities>): {
  readonly store: MongoConnectionStoreService
  readonly useCase: InstallationImportConnectionCreateUseCase
} {
  const store = connectionStore(new ImportConnectionMemoryRepository())
  return {
    store,
    useCase: configureServiceTest({
      service: InstallationImportConnectionCreateUseCase,
      mocks: [
        provide(MongoVersionDetectService, { detect }),
        provide(MongoConnectionStoreService, store),
      ],
    }),
  }
}

describe('installation-import > connections > create', () => {
  it('saves the connection with what the source reported, without the URL', async () => {
    const { store, useCase } = setup(async () => MONGO_SOURCE)

    const result = await useCase.execute(BODY)

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value).toMatchObject({
      name: 'Instalacao antiga',
      systemDatabase: 'lowcodejs',
      dataDatabase: null,
      capabilities: MONGO_SOURCE,
    })
    expect(result.value).not.toHaveProperty('url')
    expect(await store.list('actor-1')).toEqual([result.value])
  })

  it('answers 400 IMPORT_CONNECTION_FAILED when the source does not answer', async () => {
    const { store, useCase } = setup(async () => {
      throw new Error('ECONNREFUSED')
    })

    const result = await useCase.execute(BODY)

    expect(result.value).toMatchObject({
      status: 400,
      code: 'IMPORT_CONNECTION_FAILED',
    })
    expect(await store.list('actor-1')).toEqual([])
  })

  it('answers 422 SOURCE_DATA_DRIVER_UNSUPPORTED for data kept in Postgres', async () => {
    const { useCase } = setup(async () => ({
      ...MONGO_SOURCE,
      hasPostgresData: true,
    }))

    const result = await useCase.execute(BODY)

    expect(result.value).toMatchObject({
      status: 422,
      code: 'SOURCE_DATA_DRIVER_UNSUPPORTED',
    })
  })

  it('answers 400 IMPORT_DATA_DATABASE_REQUIRED when the data database is separate and unnamed', async () => {
    const separate = { ...MONGO_SOURCE, hasSeparateDataDatabase: true }
    const { useCase } = setup(async () => separate)

    const refused = await useCase.execute(BODY)
    const named = await useCase.execute({ ...BODY, dataDatabase: 'dados' })

    expect(refused.value).toMatchObject({
      status: 400,
      code: 'IMPORT_DATA_DATABASE_REQUIRED',
    })
    expect(named.value).toMatchObject({ dataDatabase: 'dados' })
  })
})
