import {
  TABLE_PERMISSION,
  WorkspaceRowForumMessageDeleteValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, DELETE } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowForumMessageDeleteUseCase from './forum-message-delete.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Exclui a própria mensagem de fórum no canal (registro)',
    description:
      'Remove uma mensagem do registro de uma tabela com estilo FORUM. Apenas o autor da mensagem pode excluí-la.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowForumMessageDeleteController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowForumMessageDeleteUseCase = getInstanceByToken(
      WorkspaceRowForumMessageDeleteUseCase,
    ),
  ) {}

  @DELETE({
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
        SCHEMAS['DELETE /tables/{slug}/rows/{_id}/forum/messages/{messageId}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceRowForumMessageDeleteValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params

    const result = await this.useCase.execute({
      ...params,
      actor: AuthenticationMiddleware.actor(request),
      isOwner: request.ownership?.isOwner,
      isAdministrator: request.ownership?.isAdministrator,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
