import {
  TABLE_PERMISSION,
  WorkspaceRowGoogleDriveDocumentCreateValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import WorkspaceRowGoogleDriveDocumentCreateUseCase from './google-drive-document-create.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Cria um Google Docs, Sheets ou Slides no Drive do usuário e um registro que o vincula, preenchido pelo mapeamento da tabela (googleDriveFields). O accessToken é o token de 1 hora que o navegador obteve (escopo drive.file) e nunca é guardado. Exige CREATE_ROW.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowGoogleDriveDocumentCreateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowGoogleDriveDocumentCreateUseCase = getInstanceByToken(
      WorkspaceRowGoogleDriveDocumentCreateUseCase,
    ),
  ) {}

  @POST({
    url: '/:slug/rows/google-drive/documents',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RateLimitMiddleware.hook(LIMITER.googleDriveInsert),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.CREATE_ROW,
        }),
      ],
      schema: SCHEMAS['POST /tables/{slug}/rows/google-drive/documents'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceRowGoogleDriveDocumentCreateValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body } = request
    const result = await this.useCase.execute({
      ...params,
      ...body,
      actor: request.actor,
      locale: request.locale,
      __isOwner: request.ownership?.isOwner,
      __isAdministrator: request.ownership?.isAdministrator,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(201).send(result.value)
  }
}
