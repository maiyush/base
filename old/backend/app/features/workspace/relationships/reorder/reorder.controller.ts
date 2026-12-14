import {
  TABLE_PERMISSION,
  WorkspaceRelationshipReorderValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRelationshipReorderUseCase from './reorder.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    // Derived summary would say relationships; the route reorders links.
    summary: 'Reordenar vínculos',
    description: 'Atualiza o `order` dos vínculos no lado múltiplo.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRelationshipReorderController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRelationshipReorderUseCase = getInstanceByToken(
      WorkspaceRelationshipReorderUseCase,
    ),
  ) {}

  @PATCH({
    url: '/:slug/relationships/:id/links/reorder',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_ROW,
        }),
      ],
      schema: SCHEMAS['PATCH /tables/{slug}/relationships/{id}/links/reorder'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceRelationshipReorderValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body } = request
    const result = await this.useCase.execute({
      ...params,
      ...body,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(204).send()
  }
}
