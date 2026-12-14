import {
  TABLE_PERMISSION,
  WorkspaceRowGroupPaginateValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowGroupPaginateUseCase from './paginate.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Retorna uma lista paginada dos itens (subdocumentos) não excluídos de um campo FIELD_GROUP dentro de uma row. Campos de senha são mascarados.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowGroupPaginateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowGroupPaginateUseCase = getInstanceByToken(
      WorkspaceRowGroupPaginateUseCase,
    ),
  ) {}

  @GET({
    url: '/:slug/rows/:rowId/groups/:groupSlug/paginated',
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
        SCHEMAS['GET /tables/{slug}/rows/{rowId}/groups/{groupSlug}/paginated'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceRowGroupPaginateValidator,
        'params' | 'query'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, query } = request
    // The query allows unknown keys (one filter per field slug), so it goes
    // first: `?slug=` must not replace the table the middleware authorized.
    const result = await this.useCase.execute({
      ...query,
      ...params,
      actor: request.actor,
      locale: request.locale,
      __isOwner: request.ownership?.isOwner,
      __isAdministrator: request.ownership?.isAdministrator,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
