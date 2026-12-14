import {
  TABLE_PERMISSION,
  WorkspaceRowPaginateValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { PUBLIC_ROUTE } from '#core/controllers'
import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import WorkspaceRowPaginateUseCase from './paginate.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Retorna uma lista paginada de registros de uma tabela com busca opcional e filtragem dinâmica',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowPaginateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowPaginateUseCase = getInstanceByToken(
      WorkspaceRowPaginateUseCase,
    ),
  ) {}

  @GET({
    url: '/:slug/rows/paginated',
    options: {
      config: PUBLIC_ROUTE,
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: true,
        }),
        // A read without a session (public table): quota per IP (F2-09).
        RateLimitMiddleware.hook(LIMITER.readAnonymous),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.VIEW_ROW,
        }),
      ],
      schema: SCHEMAS['GET /tables/{slug}/rows/paginated'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<typeof WorkspaceRowPaginateValidator, 'params' | 'query'>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, query } = request
    const result = await this.useCase.execute({
      query: { ...query, ...params },
      actor: request.actor,
      locale: request.locale,
      isOwner: request.ownership?.isOwner,
      isAdministrator: request.ownership?.isAdministrator,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
