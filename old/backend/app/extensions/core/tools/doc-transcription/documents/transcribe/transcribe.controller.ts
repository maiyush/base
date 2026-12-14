import { DocTranscriptionTranscribeValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, POST, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import { validationOptions } from '#core/validator'
import HTTPException from '#exceptions/http.exception'
import { docTranscriptionGuards } from '#extensions/core/tools/doc-transcription/_shared.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import I18nService from '#services/i18n/i18n.service'
import MultipartService from '#services/multipart/multipart.service'
import { LIMITER } from '#start/limiter'

import DocTranscriptionDocumentTranscribeUseCase, {
  DOC_TRANSCRIPTION_MAX_FILE_SIZE,
} from './transcribe.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    body: {
      type: 'object',
      required: ['file', 'documentTypeId'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Arquivo do documento a transcrever',
        },
        documentTypeId: {
          maxLength: 255,
          type: 'string',
          description: 'ID do tipo de documento cadastrado na config',
        },
      },
    },
    summary: 'Transcrever documento',
    description:
      'Recebe um arquivo via multipart/form-data junto do campo documentTypeId e devolve os campos transcritos pela API externa. Restrito a MASTER e ADMINISTRATOR.',
  },
})

@Controller({ route: '/tools' })
export default class DocTranscriptionDocumentTranscribeController {
  private readonly http = getInstanceByToken(HttpResponseService)
  private readonly i18n = getInstanceByToken(I18nService)

  constructor(
    private readonly multipart: MultipartService,
    private readonly useCase: DocTranscriptionDocumentTranscribeUseCase = getInstanceByToken(
      DocTranscriptionDocumentTranscribeUseCase,
    ),
  ) {}

  /** The `.value` (text) of a multipart field, without an assertion over `unknown`. */
  private readMultipartFieldValue(
    fields: unknown,
    key: string,
  ): string | undefined {
    if (!fields || typeof fields !== 'object') return undefined
    // `Object.entries` over `object` returns `any` as the value: the annotation is what
    // prevents that `any` from leaving here as if it were text.
    const field: unknown = Object.fromEntries(Object.entries(fields))[key]
    if (
      field &&
      typeof field === 'object' &&
      'value' in field &&
      typeof field.value === 'string'
    ) {
      return field.value
    }
    return undefined
  }

  @POST({
    url: '/doc-transcription/transcribe',
    options: {
      onRequest: [
        ...docTranscriptionGuards,
        RateLimitMiddleware.hook(LIMITER.docTranscription),
      ],
      schema: SCHEMAS['POST /tools/doc-transcription/transcribe'],
    },
  })
  async handle(request: FastifyRequest, response: FastifyReply): Promise<void> {
    const t = this.i18n.translator(request.locale)
    // The ceiling goes to the multipart, and not only to the use-case: without it the file
    // was read whole (up to the kernel's 200 MB) before any refusal.
    const data = await this.multipart.readFile(
      request,
      DOC_TRANSCRIPTION_MAX_FILE_SIZE,
    )

    if (data.kind === 'missing') {
      throw HTTPException.BadRequest(
        t('ext_core.file_required'),
        'FILE_REQUIRED',
      )
    }

    const documentTypeId = this.readMultipartFieldValue(
      data.fields,
      'documentTypeId',
    )

    if (!documentTypeId) {
      throw HTTPException.BadRequest(
        t('ext_core.doc_document_type_id_required'),
        'DOCUMENT_TYPE_ID_REQUIRED',
      )
    }

    DocTranscriptionTranscribeValidator.parse(
      { documentTypeId },
      validationOptions(request.locale),
    )

    if (data.kind === 'too-large') {
      throw HTTPException.BadRequest(
        t('common.file_too_large_20mb'),
        'DOC_FILE_TOO_LARGE',
      )
    }

    const result = await this.useCase.execute({
      documentTypeId,
      fileBuffer: data.buffer,
      filename: data.filename,
      mimetype: data.mimetype,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
