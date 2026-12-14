/// <reference types="vite/client" />
import type * as Undici from 'undici'
import { describe, expect, it, vi } from 'vitest'

import type DocTranscriptionDocumentTranscribeUseCase from '#extensions/core/tools/doc-transcription/documents/transcribe/transcribe.use-case'
import { fakeLookup, useOutboundMocks } from '#tests/outbound-fixtures'
import { transcribeUseCase, transcriptionConfig } from '#tests/unit-fixtures'

const lookupMock = vi.hoisted(() => vi.fn())
vi.mock('node:dns/promises', () => ({ lookup: lookupMock }))

// `safeFetch` uses undici's `fetch` (with the `Agent` that pins the IP); that is what
// gets swapped, not the global one.
const fetchMock = vi.hoisted(() => vi.fn())
vi.mock('undici', async (importOriginal) => ({
  ...(await importOriginal<typeof Undici>()),
  fetch: fetchMock,
}))

/**
 * `apiUrl` is the tool's configuration and went straight to the network, with the
 * API key in the `X-Api-Key` header. Since the response body comes back in `raw`, pointing the
 * URL at `169.254.169.254` was not blind SSRF: it was a read of the instance
 * metadata returned to the client.
 */

function transcribe(
  apiUrl: string,
): ReturnType<DocTranscriptionDocumentTranscribeUseCase['execute']> {
  const useCase = transcribeUseCase(
    transcriptionConfig({
      apiUrl,
      apiKey: 'chave-secreta',
      documentTypes: [
        {
          id: 'rg',
          name: 'RG',
          description: null,
          responseFields: [{ key: 'nome', label: 'Nome', type: 'string' }],
        },
      ],
    }),
  )

  return useCase.execute({
    locale: 'pt-BR',
    documentTypeId: 'rg',
    fileBuffer: Buffer.from('conteudo'),
    filename: 'rg.png',
    mimetype: 'image/png',
  })
}

useOutboundMocks(lookupMock, fetchMock, fakeLookup({}, '93.184.216.34'))

describe('doc-transcription > apiUrl', () => {
  it.each([
    ['metadados de nuvem', 'http://169.254.169.254/latest/meta-data/'],
    ['loopback', 'http://127.0.0.1:8080/transcribe'],
    ['rede privada', 'http://192.168.0.10/transcribe'],
    ['esquema de arquivo', 'file:///etc/passwd'],
  ])('refuses %s without calling the network', async (_label, apiUrl) => {
    const result = await transcribe(apiUrl)

    expect(result.isLeft()).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('chama o destino publico', async () => {
    fetchMock.mockImplementation(
      async () =>
        new Response(JSON.stringify({ data: { nome: 'Kirby' } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    )

    const result = await transcribe('https://api.exemplo.com/transcribe')

    expect(result.isRight()).toBe(true)
  })
})
