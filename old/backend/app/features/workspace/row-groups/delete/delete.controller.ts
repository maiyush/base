import {
  TABLE_PERMISSION,
  WorkspaceRowGroupDeleteValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, DELETE, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowGroupDeleteUseCase from './delete.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Remove permanentemente um item (subdocumento) do array de um campo FIELD_GROUP dentro de uma row. É um hard delete.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowGroupDeleteController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowGroupDeleteUseCase = getInstanceByToken(
      WorkspaceRowGroupDeleteUseCase,
    ),
  ) {}

  @DELETE({
    url: '/:slug/rows/:rowId/groups/:groupSlug/:itemId',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.REMOVE_ROW,
        }),
      ],
      schema:
        SCHEMAS[
          'DELETE /tables/{slug}/rows/{rowId}/groups/{groupSlug}/{itemId}'
        ],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceRowGroupDeleteValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params
    const result = await this.useCase.execute({
      ...params,
      actor: request.actor,
      locale: request.locale,
      __isOwner: request.ownership?.isOwner,
      __isAdministrator: request.ownership?.isAdministrator,
      __ownOnly: request.ownership?.ownOnly === true,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(204).send()
  }
}
