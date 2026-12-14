import {
  TABLE_PERMISSION,
  WorkspaceRowReactionValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowReactionUseCase from './reaction.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Adiciona reação a um registro',
    description:
      'Adiciona ou atualiza uma reação (like/unlike) do usuário em um campo de reação de um registro. Cada usuário tem uma única reação por campo (upsert). Retorna o registro atualizado.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowReactionController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowReactionUseCase = getInstanceByToken(
      WorkspaceRowReactionUseCase,
    ),
  ) {}

  @POST({
    url: '/:slug/rows/:_id/reaction',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_ROW,
        }),
      ],
      schema: SCHEMAS['POST /tables/{slug}/rows/{_id}/reaction'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<typeof WorkspaceRowReactionValidator, 'params' | 'body'>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body: payload } = request
    const result = await this.useCase.execute({
      ...payload,
      ...params,
      actor: AuthenticationMiddleware.actor(request),
      isOwner: request.ownership?.isOwner,
      isAdministrator: request.ownership?.isAdministrator,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
