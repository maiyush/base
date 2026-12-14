import {
  TABLE_PERMISSION,
  WorkspaceRelationshipUnlinkValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, DELETE, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRelationshipUnlinkUseCase from './unlink.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Desvincular registros',
    description: 'Remove um vínculo (RelationshipLink) pelo seu id.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRelationshipUnlinkController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRelationshipUnlinkUseCase = getInstanceByToken(
      WorkspaceRelationshipUnlinkUseCase,
    ),
  ) {}

  @DELETE({
    url: '/:slug/relationships/:id/links/:linkId',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_ROW,
        }),
      ],
      schema:
        SCHEMAS['DELETE /tables/{slug}/relationships/{id}/links/{linkId}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceRelationshipUnlinkValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params

    const result = await this.useCase.execute({
      ...params,
      actor: AuthenticationMiddleware.actor(request),
      __ownOnly: request.ownership?.ownOnly === true,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(204).send()
  }
}
