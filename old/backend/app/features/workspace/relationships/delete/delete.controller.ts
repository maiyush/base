import {
  TABLE_PERMISSION,
  WorkspaceRelationshipDeleteValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, DELETE, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRelationshipDeleteUseCase from './delete.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Faz soft-delete da RelationshipDefinition e remove todos os seus vínculos.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRelationshipDeleteController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRelationshipDeleteUseCase = getInstanceByToken(
      WorkspaceRelationshipDeleteUseCase,
    ),
  ) {}

  @DELETE({
    url: '/:slug/relationships/:id',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.REMOVE_FIELD,
        }),
      ],
      schema: SCHEMAS['DELETE /tables/{slug}/relationships/{id}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceRelationshipDeleteValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params

    const result = await this.useCase.execute({
      ...params,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(204).send()
  }
}
