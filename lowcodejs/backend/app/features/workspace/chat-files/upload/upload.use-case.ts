import {
  left,
  right,
  ALLOWED_IMAGE_TYPES,
  ALLOWED_PDF_TYPES,
  CHAT_MAX_FILE_SIZE,
} from '@lowcodejs/shared'
import type { Either, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { PDFParse } from 'pdf-parse'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import I18nService from '#services/i18n/i18n.service'

/**
 * The first bytes of each accepted image. The `contentType` is what the client
 * declared, and the image comes back as `data:<contentType>` without anyone looking at the
 * content: text declared `image/png` came out as a PNG data URI. PDF does not
 * go here because the parser already refuses what is not a PDF.
 */
const IMAGE_SIGNATURES: Readonly<Record<string, (buffer: Buffer) => boolean>> =
  {
    'image/png': (buffer) =>
      buffer
        .subarray(0, 8)
        .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    'image/jpeg': (buffer) =>
      buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff,
    'image/gif': (buffer) =>
      ['GIF87a', 'GIF89a'].includes(buffer.subarray(0, 6).toString('latin1')),
    'image/webp': (buffer) =>
      buffer.subarray(0, 4).toString('latin1') === 'RIFF' &&
      buffer.subarray(8, 12).toString('latin1') === 'WEBP',
  }

// The controller reads the ceiling from here for the multipart limit.
export { CHAT_MAX_FILE_SIZE }

type ChatUploadPayload = Readonly<{
  buffer: Buffer
  contentType: string
  filename: string
}>

type ChatUploadResult =
  | {
      type: 'image'
      filename: string
      content_type: string
      data_uri: string
    }
  | {
      type: 'pdf'
      filename: string
      page_count: number
      extracted_text: string
    }

type Response = Either<HTTPException, ChatUploadResult>

/**
 * Transforms the chat attachment: an image becomes a base64 data URI, a PDF becomes text.
 *
 * It does not go through the multipart upload of `storage/files/` because the file is
 * **transformed** and discarded, never kept — a chat attachment that became a
 * `Storage` document would pile up forever.
 */
@Service()
export default class WorkspaceChatFileUploadUseCase {
  constructor(private readonly i18n: I18nService) {}

  async execute(
    payload: Merge<ChatUploadPayload, WithLocale>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const { buffer, contentType, filename } = payload

      if (
        !ALLOWED_IMAGE_TYPES.has(contentType) &&
        !ALLOWED_PDF_TYPES.has(contentType)
      ) {
        return left(
          HTTPException.BadRequest(
            t({ key: 'chat.file_type_unsupported', params: { contentType } }),
            'CHAT_FILE_TYPE_UNSUPPORTED',
          ),
        )
      }

      if (buffer.length > CHAT_MAX_FILE_SIZE) {
        return left(
          HTTPException.BadRequest(
            t('common.file_too_large_20mb'),
            'CHAT_FILE_TOO_LARGE',
          ),
        )
      }

      if (ALLOWED_IMAGE_TYPES.has(contentType)) {
        if (!IMAGE_SIGNATURES[contentType]?.(buffer)) {
          return left(
            HTTPException.BadRequest(
              t('chat.file_type_mismatch'),
              'CHAT_FILE_TYPE_MISMATCH',
            ),
          )
        }

        const b64 = buffer.toString('base64')

        return right({
          type: 'image',
          filename,
          content_type: contentType,
          data_uri: `data:${contentType};base64,${b64}`,
        })
      }

      try {
        const parser = new PDFParse({ data: new Uint8Array(buffer) })
        const textResult = await parser.getText()

        return right({
          type: 'pdf',
          filename,
          page_count: textResult.total,
          extracted_text: textResult.text.trim() || '(PDF sem texto extraível)',
        })
      } catch (error) {
        // The parser error text stays in the log: it is an implementation detail, and
        // repeating it to the client does not help them fix the file.
        logger.error(
          { err: error },
          '[workspace/chat-files > upload][pdf][error]',
        )
        return left(
          HTTPException.BadRequest(
            t('chat.file_pdf_error'),
            'CHAT_FILE_PDF_ERROR',
          ),
        )
      }
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/chat-files > upload][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_CHAT_FILE_UPLOAD_ERROR',
        ),
      )
    }
  }
}
