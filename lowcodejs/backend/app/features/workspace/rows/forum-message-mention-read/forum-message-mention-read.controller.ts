import {
  TABLE_PERMISSION,
  WorkspaceRowForumMessageMentionReadValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PUT } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowForumMessageMentionReadUseCase from './forum-message-mention-read.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Marca menção de fórum como lida',
    description:
      'Marca a menção do usuário em uma mensagem de fórum como lida. O usuário deve ter sido mencionado na mensagem.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowForumMessageMentionReadController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowForumMessageMentionReadUseCase = getInstanceByToken(
      WorkspaceRowForumMessageMentionReadUseCase,
    ),
  ) {}

  @PUT({
    url: '/:slug/rows/:_id/forum/messages/:messageId/mention-read',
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
        SCHEMAS[
          'PUT /tables/{slug}/rows/{_id}/forum/messages/{messageId}/mention-read'
        ],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceRowForumMessageMentionReadValidator>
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
