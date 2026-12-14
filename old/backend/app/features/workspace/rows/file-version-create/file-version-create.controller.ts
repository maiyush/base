import {
  TABLE_PERMISSION,
  WorkspaceRowFileVersionCreateValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowFileVersionCreateUseCase from './file-version-create.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Enviar nova versão do arquivo',
    description:
      'O arquivo enviado (o id de um upload da própria conta, pelo multipart de `/files`) passa a ser o do campo FILE, e os que ele substitui entram nas versões. Passa pela edição comum do registro.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowFileVersionCreateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowFileVersionCreateUseCase = getInstanceByToken(
      WorkspaceRowFileVersionCreateUseCase,
    ),
  ) {}

  @POST({
    url: '/:slug/rows/:_id/files/:fieldId/versions',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_ROW,
        }),
      ],
      schema:
        SCHEMAS['POST /tables/{slug}/rows/{_id}/files/{fieldId}/versions'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceRowFileVersionCreateValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body } = request
    const result = await this.useCase.execute({
      ...params,
      ...body,
      actor: AuthenticationMiddleware.actor(request),
      locale: request.locale,
      __ownOnly: request.ownership?.ownOnly === true,
      __isOwner: request.ownership?.isOwner,
      __isAdministrator: request.ownership?.isAdministrator,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
