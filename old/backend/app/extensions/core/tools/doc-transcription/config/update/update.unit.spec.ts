import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import HTTPException from '#exceptions/http.exception'
import { DocTranscriptionConfigMemoryRepository } from '#extensions/core/tools/doc-transcription/repositories/doc-transcription-config/doc-transcription-config.memory.repository'
import { docTranscriptionConfigs } from '#tests/doc-transcription-fixtures'

import DocTranscriptionConfigUpdateUseCase from './update.use-case'

function setup(): {
  useCase: DocTranscriptionConfigUpdateUseCase
  configs: DocTranscriptionConfigMemoryRepository
} {
  const configs = new DocTranscriptionConfigMemoryRepository()
  const useCase = configureServiceTest({
    service: DocTranscriptionConfigUpdateUseCase,
    mocks: [docTranscriptionConfigs(configs)],
  })
  return { useCase, configs }
}

const DOCUMENT_TYPE = {
  id: 'cnh',
  name: 'CNH',
  description: null,
  responseFields: [{ key: 'numero', label: 'Número', type: 'string' as const }],
}

describe('doc-transcription > config > update', () => {
  it('stores the key sealed and answers only that it is configured', async () => {
    const { useCase, configs } = setup()

    const result = await useCase.execute({
      locale: 'pt-BR',
      apiUrl: 'https://a.example',
      apiKey: ' chave ',
      documentTypes: [DOCUMENT_TYPE],
    })

    expect(result.value).toEqual({
      apiUrl: 'https://a.example',
      model: null,
      documentTypes: [DOCUMENT_TYPE],
      apiKeyConfigured: true,
    })
    const stored = await configs.findCurrent()
    expect(stored?.apiKey).toMatch(/^enc:/)
  })

  // TOOL-07: "Padrão do servidor" sends `model: null`, and the update dropped it like an
  // absent field: once a model was picked there was no way back to the server default.
  it('null model goes back to the server default; absent keeps it', async () => {
    const { useCase } = setup()
    await useCase.execute({ locale: 'pt-BR', model: 'gpt-4o' })

    const kept = await useCase.execute({ locale: 'pt-BR' })
    expect(kept.value).toMatchObject({ model: 'gpt-4o' })

    const cleared = await useCase.execute({ locale: 'pt-BR', model: null })
    expect(cleared.value).toMatchObject({ model: null })
  })

  it('refuses document types with the same id', async () => {
    const { useCase } = setup()

    const result = await useCase.execute({
      locale: 'pt-BR',
      documentTypes: [DOCUMENT_TYPE, DOCUMENT_TYPE],
    })

    expect(result.value).toBeInstanceOf(HTTPException)
    expect(result.value).toMatchObject({
      status: 400,
      code: 'DUPLICATE_DOCUMENT_TYPE_ID',
    })
  })

  it('refuses a new address over a stored key unless the key comes again', async () => {
    const { useCase } = setup()
    await useCase.execute({
      locale: 'pt-BR',
      apiUrl: 'https://a.example',
      apiKey: 'chave',
    })

    const result = await useCase.execute({
      locale: 'pt-BR',
      apiUrl: 'https://b.example',
    })

    expect(result.value).toMatchObject({
      status: 422,
      code: 'SECRET_REQUIRED_ON_ENDPOINT_CHANGE',
    })
  })
})
