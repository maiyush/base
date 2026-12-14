import {
  TABLE_PERMISSION,
  WorkspaceRelationshipCreateValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRelationshipCreateUseCase from './create.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Cria uma RelationshipDefinition (fonte de verdade do vínculo) entre dois lados (source/target). A cardinalidade é derivada do field.multiple de cada lado.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRelationshipCreateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRelationshipCreateUseCase = getInstanceByToken(
      WorkspaceRelationshipCreateUseCase,
    ),
  ) {}

  @POST({
    url: '/:slug/relationships',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.CREATE_FIELD,
        }),
      ],
      schema: SCHEMAS['POST /tables/{slug}/relationships'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceRelationshipCreateValidator,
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

    return response.status(201).send(result.value)
  }
}
