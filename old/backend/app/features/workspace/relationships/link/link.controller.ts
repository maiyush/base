import {
  TABLE_PERMISSION,
  WorkspaceRelationshipLinkValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRelationshipLinkUseCase from './link.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Vincular registros',
    description:
      'Cria um vínculo (RelationshipLink) entre dois registros, pelos dois lados. `side` indica qual lado é a tabela do `:slug`; `recordId` é o registro deste lado e `otherId` o do outro. Aplica as regras de cardinalidade (canLink).',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRelationshipLinkController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRelationshipLinkUseCase = getInstanceByToken(
      WorkspaceRelationshipLinkUseCase,
    ),
  ) {}

  @POST({
    url: '/:slug/relationships/:id/links',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.CREATE_ROW,
        }),
      ],
      schema: SCHEMAS['POST /tables/{slug}/relationships/{id}/links'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceRelationshipLinkValidator,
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
