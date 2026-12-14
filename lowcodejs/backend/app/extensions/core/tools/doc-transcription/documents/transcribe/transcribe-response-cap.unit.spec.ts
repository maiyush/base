import { Response } from 'undici'
import { describe, expect, it, vi } from 'vitest'

import { realOutbound } from '#tests/outbound-fixtures'
import { transcribeUseCase, transcriptionConfig } from '#tests/unit-fixtures'

/**
 * The external API's response was read with `res.json()`, without a ceiling: the remote
 * server -- configured by the operator, but outside this installation's control
 * -- sent into the process memory whatever body it wanted. The error body,
 * with `res.text()`, likewise.
 */

// The real guard, with `safeFetch` swapped: the ceiling that matters is
// `readTextWithin`'s, which stays the real one.
const outbound = realOutbound()
const safeFetchMock = vi.spyOn(outbound, 'safeFetch')

const { TRANSCRIPTION_RESPONSE_MAX_BYTES } =
  await import('#extensions/core/tools/doc-transcription/documents/transcribe/transcribe.use-case')

const useCase = transcribeUseCase(transcriptionConfig(), outbound)

const INPUT = {
  documentTypeId: 'cnh',
  fileBuffer: Buffer.from('%PDF-1.4'),
  filename: 'cnh.pdf',
  mimetype: 'application/pdf',
}

describe('doc-transcription > remote response cap', () => {
  it('stops reading the response above the ceiling', async () => {
    const huge = JSON.stringify({
      numero: 'x'.repeat(TRANSCRIPTION_RESPONSE_MAX_BYTES + 1),
    })
    safeFetchMock.mockResolvedValue(new Response(huge, { status: 200 }))

    const result = await useCase.execute({ ...INPUT, locale: 'pt-BR' })

    expect(result.isLeft()).toBe(true)
    expect(result.value).toMatchObject({
      code: 'TRANSCRIPTION_RESPONSE_TOO_LARGE',
    })
  })

  it('a response within the cap goes on normally', async () => {
    safeFetchMock.mockResolvedValue(
      new Response(JSON.stringify({ numero: '123' }), { status: 200 }),
    )

    const result = await useCase.execute({ ...INPUT, locale: 'pt-BR' })

    expect(result.isRight()).toBe(true)
  })
})
