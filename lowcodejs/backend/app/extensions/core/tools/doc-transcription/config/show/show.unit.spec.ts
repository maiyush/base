import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { DocTranscriptionConfigMemoryRepository } from '#extensions/core/tools/doc-transcription/repositories/doc-transcription-config/doc-transcription-config.memory.repository'
import { docTranscriptionConfigs } from '#tests/doc-transcription-fixtures'

import DocTranscriptionConfigShowUseCase from './show.use-case'

function setup(): {
  useCase: DocTranscriptionConfigShowUseCase
  configs: DocTranscriptionConfigMemoryRepository
} {
  const configs = new DocTranscriptionConfigMemoryRepository()
  const useCase = configureServiceTest({
    service: DocTranscriptionConfigShowUseCase,
    mocks: [docTranscriptionConfigs(configs)],
  })
  return { useCase, configs }
}

describe('doc-transcription > config > show', () => {
  it('creates the empty config on the first read', async () => {
    const { useCase, configs } = setup()

    const result = await useCase.execute({ locale: 'pt-BR' })

    expect(result.value).toEqual({
      apiUrl: null,
      model: null,
      documentTypes: [],
      apiKeyConfigured: false,
    })
    expect(await configs.findCurrent()).not.toBeNull()
  })

  it('says the key is there without giving it back', async () => {
    const { useCase, configs } = setup()
    await configs.saveCurrent({ apiUrl: 'https://a.example', apiKey: 'chave' })

    const result = await useCase.execute({ locale: 'pt-BR' })

    expect(result.value).toMatchObject({
      apiUrl: 'https://a.example',
      apiKeyConfigured: true,
    })
    expect(result.value).not.toHaveProperty('apiKey')
  })
})
