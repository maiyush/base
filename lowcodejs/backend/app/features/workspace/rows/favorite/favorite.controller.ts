import {
  TABLE_PERMISSION,
  WorkspaceRowFavoriteValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PUT } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowFavoriteUseCase from './favorite.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Marcar ou desmarcar favorito',
    description:
      'Marca (`favorite: true`) ou desmarca o registro como favorito de quem está logado. A marca é por usuário e alimenta a pasta virtual "Favoritos" do layout Documentos (`?favorites=true` na listagem).',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowFavoriteController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowFavoriteUseCase = getInstanceByToken(
      WorkspaceRowFavoriteUseCase,
    ),
  ) {}

  @PUT({
    url: '/:slug/rows/:_id/favorite',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.VIEW_ROW,
        }),
      ],
      schema: SCHEMAS['PUT /tables/{slug}/rows/{_id}/favorite'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<typeof WorkspaceRowFavoriteValidator, 'params' | 'body'>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body } = request
    const result = await this.useCase.execute({
      ...params,
      ...body,
      actor: AuthenticationMiddleware.actor(request),
      locale: request.locale,
      isOwner: request.ownership?.isOwner,
      isAdministrator: request.ownership?.isAdministrator,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
