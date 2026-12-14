import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { SettingMemoryRepository } from '#repositories/setting/setting.memory.repository'
import { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import SettingService from '#services/setting/setting.service'
import type { S3ProbeInput } from '#services/storage-config/storage-config.contract'
import { StorageConfigContract } from '#services/storage-config/storage-config.contract'
import { provide } from '#tests/di-fixtures'
import { settingServiceFor } from '#tests/setting-fixtures'

import AdministratorSettingTestStorageUseCase from './test-storage.use-case'

async function setup(): Promise<{
  readonly probed: S3ProbeInput[]
  readonly useCase: AdministratorSettingTestStorageUseCase
}> {
  const settings = new SettingMemoryRepository()
  const service = settingServiceFor(settings, new WorkspaceMemoryRepository())
  await service.updateCurrent({
    STORAGE_ENDPOINT: 'https://s3.gravado',
    STORAGE_ACCESS_KEY: 'chave-gravada',
    STORAGE_SECRET_KEY: 'segredo-gravado',
  })

  const probed: S3ProbeInput[] = []
  const useCase = configureServiceTest({
    service: AdministratorSettingTestStorageUseCase,
    mocks: [
      provide(SettingService, service),
      provide(StorageConfigContract, {
        probeS3: async (input: S3ProbeInput): Promise<string> => {
          probed.push(input)
          return 'OK'
        },
      }),
    ],
  })
  return { probed, useCase }
}

describe('settings > test-storage', () => {
  it('probes the stored endpoint with the stored credentials', async () => {
    const { probed, useCase } = await setup()

    const result = await useCase.execute({
      locale: 'pt-BR',
      STORAGE_ENDPOINT: 'https://s3.gravado',
      STORAGE_BUCKET: 'arquivos',
    })

    expect(result.isRight()).toBe(true)
    expect(probed).toEqual([
      expect.objectContaining({
        endpoint: 'https://s3.gravado',
        accessKey: 'chave-gravada',
        secretKey: 'segredo-gravado',
      }),
    ])
  })

  it('never signs for another endpoint with the stored secret', async () => {
    const { probed, useCase } = await setup()

    const result = await useCase.execute({
      locale: 'pt-BR',
      STORAGE_ENDPOINT: 'https://s3.de-quem-digitou',
      STORAGE_BUCKET: 'arquivos',
    })

    expect(result.value).toMatchObject({
      status: 422,
      code: 'SECRET_REQUIRED_ON_ENDPOINT_CHANGE',
    })
    expect(probed).toEqual([])
  })
})
