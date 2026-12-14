import {
  TABLE_PERMISSION,
  WorkspaceRelationshipUpdateValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PUT } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRelationshipUpdateUseCase from './update.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description: 'Atualiza name, endpoints (source/target) ou onDelete.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRelationshipUpdateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRelationshipUpdateUseCase = getInstanceByToken(
      WorkspaceRelationshipUpdateUseCase,
    ),
  ) {}

  @PUT({
    url: '/:slug/relationships/:id',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_FIELD,
        }),
      ],
      schema: SCHEMAS['PUT /tables/{slug}/relationships/{id}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceRelationshipUpdateValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body } = request
    const result = await this.useCase.execute({
      ...params,
      ...body,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
