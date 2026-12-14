import {
  TABLE_PERMISSION,
  WorkspaceRowForumMessageCreateValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowForumMessageCreateUseCase from './forum-message-create.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Cria uma mensagem de fórum no canal (registro)',
    description:
      'Adiciona uma mensagem ao registro de uma tabela com estilo FORUM. Apenas o criador ou membros podem postar em canais privados. A mensagem deve ter texto ou pelo menos um anexo. Menções geram notificação por email.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowForumMessageCreateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowForumMessageCreateUseCase = getInstanceByToken(
      WorkspaceRowForumMessageCreateUseCase,
    ),
  ) {}

  @POST({
    url: '/:slug/rows/:_id/forum/messages',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.VIEW_ROW,
        }),
      ],
      schema: SCHEMAS['POST /tables/{slug}/rows/{_id}/forum/messages'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceRowForumMessageCreateValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body } = request
    const result = await this.useCase.execute({
      ...body,
      ...params,
      actor: AuthenticationMiddleware.actor(request),
      isOwner: request.ownership?.isOwner,
      isAdministrator: request.ownership?.isAdministrator,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
