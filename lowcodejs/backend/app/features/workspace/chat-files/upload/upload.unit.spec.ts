import { CHAT_MAX_FILE_SIZE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import I18nService from '#services/i18n/i18n.service'

import WorkspaceChatFileUploadUseCase from './upload.use-case'

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])

function upload(
  buffer: Buffer,
  contentType: string,
): ReturnType<WorkspaceChatFileUploadUseCase['execute']> {
  return new WorkspaceChatFileUploadUseCase(new I18nService()).execute({
    locale: 'pt-BR',
    buffer,
    contentType,
    filename: 'anexo',
  })
}

describe('chat > files > upload', () => {
  it('turns an image into a base64 data URI, without storing it', async () => {
    const result = await upload(PNG, 'image/png')

    expect(result.value).toEqual({
      type: 'image',
      filename: 'anexo',
      content_type: 'image/png',
      data_uri: `data:image/png;base64,${PNG.toString('base64')}`,
    })
  })

  it('answers 400 CHAT_FILE_TYPE_UNSUPPORTED for a type outside images and PDF', async () => {
    const result = await upload(Buffer.from('<svg/>'), 'image/svg+xml')

    expect(result.value).toMatchObject({
      status: 400,
      code: 'CHAT_FILE_TYPE_UNSUPPORTED',
    })
  })

  it('answers 400 CHAT_FILE_TOO_LARGE over the cap', async () => {
    const big = Buffer.alloc(CHAT_MAX_FILE_SIZE + 1)
    PNG.copy(big)

    const result = await upload(big, 'image/png')

    expect(result.value).toMatchObject({
      status: 400,
      code: 'CHAT_FILE_TOO_LARGE',
    })
  })

  it('answers 400 CHAT_FILE_TYPE_MISMATCH when the bytes are not the declared image', async () => {
    const result = await upload(Buffer.from('GIF89a...'), 'image/png')

    expect(result.value).toMatchObject({
      status: 400,
      code: 'CHAT_FILE_TYPE_MISMATCH',
    })
  })

  it('answers 400 CHAT_FILE_PDF_ERROR for a PDF the parser cannot read', async () => {
    const result = await upload(Buffer.from('nao e pdf'), 'application/pdf')

    expect(result.value).toMatchObject({
      status: 400,
      code: 'CHAT_FILE_PDF_ERROR',
    })
  })
})
