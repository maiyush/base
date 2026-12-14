import {
  TABLE_PERMISSION,
  WorkspaceRowForumMessageUpdateValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PUT } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowForumMessageUpdateUseCase from './forum-message-update.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Atualiza a própria mensagem de fórum no canal (registro)',
    description:
      'Edita uma mensagem existente do registro de uma tabela com estilo FORUM. Apenas o autor da mensagem pode editá-la. Apenas novos mencionados são notificados.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowForumMessageUpdateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowForumMessageUpdateUseCase = getInstanceByToken(
      WorkspaceRowForumMessageUpdateUseCase,
    ),
  ) {}

  @PUT({
    url: '/:slug/rows/:_id/forum/messages/:messageId',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.VIEW_ROW,
        }),
      ],
      schema:
        SCHEMAS['PUT /tables/{slug}/rows/{_id}/forum/messages/{messageId}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceRowForumMessageUpdateValidator,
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
