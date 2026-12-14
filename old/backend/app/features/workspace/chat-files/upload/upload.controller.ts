/**
 * File upload endpoint for the chat. The controller reads the multipart and
 * delegates; the transformation (data URI or extracted text) lives in the use-case.
 */
import { AREA_CAPABILITY } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import HTTPException from '#exceptions/http.exception'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import I18nService from '#services/i18n/i18n.service'
import MultipartService from '#services/multipart/multipart.service'
import { LIMITER } from '#start/limiter'

import WorkspaceChatFileUploadUseCase, {
  CHAT_MAX_FILE_SIZE,
} from './upload.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    body: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Arquivo a ser enviado (imagem ou PDF, máximo 20 MB)',
        },
      },
    },
    summary: 'Upload de arquivo para o chat',
    description:
      'Recebe um único arquivo (imagem PNG/JPG/GIF/WebP ou PDF, máximo 20 MB) e retorna os dados processados para envio via Socket.IO. Imagens são convertidas em data URI base64; PDFs têm o texto extraído.',
  },
})

@Controller()
export default class WorkspaceChatFileUploadController {
  private readonly http = getInstanceByToken(HttpResponseService)
  private readonly i18n = getInstanceByToken(I18nService)

  constructor(
    private readonly multipart: MultipartService,
    private readonly useCase: WorkspaceChatFileUploadUseCase = getInstanceByToken(
      WorkspaceChatFileUploadUseCase,
    ),
  ) {}

  @POST({
    url: '/chat/upload',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RateLimitMiddleware.hook(LIMITER.upload),
        // The same capability the chat socket requires. Without it any authenticated
        // account used the server's PDF parser.
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_CHAT),
      ],
      schema: SCHEMAS['POST /chat/upload'],
    },
  })
  async handle(request: FastifyRequest, response: FastifyReply): Promise<void> {
    const t = this.i18n.translator(request.locale)
    // The ceiling goes to the multipart: without it the file was read whole (up to the
    // kernel's 200 MB) before the use-case refused above 20 MB.
    const file = await this.multipart.readFile(request, CHAT_MAX_FILE_SIZE)

    if (file.kind === 'missing') {
      return this.http.sendError(
        response,
        HTTPException.BadRequest(t('chat.file_missing'), 'CHAT_FILE_MISSING'),
      )
    }

    if (file.kind === 'too-large') {
      return this.http.sendError(
        response,
        HTTPException.BadRequest(
          t('common.file_too_large_20mb'),
          'CHAT_FILE_TOO_LARGE',
        ),
      )
    }

    const result = await this.useCase.execute({
      buffer: file.buffer,
      contentType: file.mimetype || '',
      filename: file.filename || 'arquivo',
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
