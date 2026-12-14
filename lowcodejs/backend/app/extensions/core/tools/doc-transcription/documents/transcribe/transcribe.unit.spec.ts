import { configureServiceTest } from 'fastify-decorators/testing'
import { Response } from 'undici'
import { describe, expect, it } from 'vitest'

import DocTranscriptionConfigService from '#extensions/core/tools/doc-transcription/doc-transcription-config.service'
import { HttpOutboundFake } from '#services/http-outbound/http-outbound.fake'
import { provide } from '#tests/di-fixtures'
import { provideOutbound } from '#tests/outbound-fixtures'
import { transcribeUseCase, transcriptionConfig } from '#tests/unit-fixtures'

import DocTranscriptionDocumentTranscribeUseCase, {
  DOC_TRANSCRIPTION_MAX_FILE_SIZE,
} from './transcribe.use-case'

const API = 'https://transcritor.example/'

const INPUT = {
  documentTypeId: 'cnh',
  fileBuffer: Buffer.from('%PDF-1.4'),
  filename: 'cnh.pdf',
  mimetype: 'application/pdf',
  locale: 'pt-BR',
} as const

/** The use-case with the CNH config and the remote API in `outbound`. */
function setup(
  outbound: HttpOutboundFake,
  config = transcriptionConfig({ apiUrl: API }),
): DocTranscriptionDocumentTranscribeUseCase {
  return transcribeUseCase(config, outbound)
}

describe('doc-transcription > documents > transcribe', () => {
  it('answers only the declared fields, read under `data`', async () => {
    const outbound = new HttpOutboundFake().respondJson(API, {
      data: { numero: '123', extra: 'vazou' },
      model: 'x',
    })

    const result = await setup(outbound).execute(INPUT)

    expect(result.isRight()).toBe(true)
    expect(result.value).toEqual({
      documentTypeId: 'cnh',
      documentTypeName: 'CNH',
      fields: [
        { key: 'numero', label: 'Número', type: 'string', value: '123' },
      ],
      raw: { numero: '123' },
    })
    expect(outbound.requests.map((request) => request.url)).toEqual([API])
  })

  it.each([
    [
      'a file type it does not read',
      { mimetype: 'text/plain' },
      'DOC_FILE_TYPE_UNSUPPORTED',
    ],
    [
      'a file over the cap',
      { fileBuffer: Buffer.alloc(DOC_TRANSCRIPTION_MAX_FILE_SIZE + 1) },
      'DOC_FILE_TOO_LARGE',
    ],
    ['an empty file', { fileBuffer: Buffer.alloc(0) }, 'DOC_FILE_EMPTY'],
    [
      'a document type the config lacks',
      { documentTypeId: 'rg' },
      'DOCUMENT_TYPE_NOT_FOUND',
    ],
  ])('answers 400 for %s, without calling the API', async (_, change, code) => {
    const outbound = new HttpOutboundFake()

    const result = await setup(outbound).execute({ ...INPUT, ...change })

    expect(result.value).toMatchObject({ status: 400, code })
    expect(outbound.requests).toEqual([])
  })

  it.each([
    ['URL', { apiUrl: '' }, 'API_NOT_CONFIGURED'],
    ['key', { apiKey: '' }, 'API_KEY_NOT_CONFIGURED'],
  ])('answers 400 without the API %s', async (_, change, code) => {
    const outbound = new HttpOutboundFake()

    const result = await setup(
      outbound,
      transcriptionConfig({ apiUrl: API, ...change }),
    ).execute(INPUT)

    expect(result.value).toMatchObject({ status: 400, code })
    expect(outbound.requests).toEqual([])
  })

  it('answers 400 when the guard refuses the destination', async () => {
    const outbound = new HttpOutboundFake()
    outbound.blocked.add('transcritor.example')

    const result = await setup(outbound).execute(INPUT)

    expect(result.value).toMatchObject({
      status: 400,
      code: 'API_URL_REJECTED',
    })
  })

  it('answers 502 without the remote detail when the API refuses', async () => {
    const outbound = new HttpOutboundFake().respondJson(
      API,
      { segredo: 'interno' },
      500,
    )

    const result = await setup(outbound).execute(INPUT)

    expect(result.value).toMatchObject({
      status: 502,
      code: 'TRANSCRIPTION_API_ERROR',
    })
    expect(JSON.stringify(result.value)).not.toContain('interno')
  })

  it('answers 502 when the API answers something that is not JSON', async () => {
    const outbound = new HttpOutboundFake()
    outbound.routes.set(API, () => new Response('<html/>', { status: 200 }))

    const result = await setup(outbound).execute(INPUT)

    expect(result.value).toMatchObject({
      status: 502,
      code: 'TRANSCRIPTION_API_INVALID_RESPONSE',
    })
  })

  it('answers 502 when the API is unreachable', async () => {
    const outbound = new HttpOutboundFake()
    outbound.routes.set(API, () => {
      throw new Error('ECONNREFUSED')
    })

    const result = await setup(outbound).execute(INPUT)

    expect(result.value).toMatchObject({
      status: 502,
      code: 'TRANSCRIPTION_API_UNREACHABLE',
    })
  })

  it('answers its own 500 when the config cannot be read', async () => {
    const useCase = configureServiceTest({
      service: DocTranscriptionDocumentTranscribeUseCase,
      mocks: [
        provide(DocTranscriptionConfigService, {
          getOrCreate: (): Promise<never> =>
            Promise.reject(new Error('mongo down')),
        }),
        provideOutbound(new HttpOutboundFake()),
      ],
    })

    const result = await useCase.execute(INPUT)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'TRANSCRIPTION_INTERNAL_ERROR',
    })
  })
})
