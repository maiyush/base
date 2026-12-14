import {
  TABLE_PERMISSION,
  WorkspaceRelationshipListBySideValidator,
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

import WorkspaceRelationshipListBySideUseCase from './list-by-side.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Listar vínculos por lado',
    description:
      'Lista paginada dos vínculos de um registro num lado (source/target). Alimenta a tabela interna de gestão do detalhe.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRelationshipListBySideController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRelationshipListBySideUseCase = getInstanceByToken(
      WorkspaceRelationshipListBySideUseCase,
    ),
  ) {}

  @GET({
    url: '/:slug/relationships/:id/links',
    options: {
      config: PUBLIC_ROUTE,
      onRequest: [
        AuthenticationMiddleware.hook({ optional: true }),
        // A read without a session (public table): quota per IP (F2-09).
        RateLimitMiddleware.hook(LIMITER.readAnonymous),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.VIEW_ROW,
        }),
      ],
      schema: SCHEMAS['GET /tables/{slug}/relationships/{id}/links'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceRelationshipListBySideValidator,
        'params' | 'query'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, query } = request
    const result = await this.useCase.execute({
      ...params,
      ...query,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
