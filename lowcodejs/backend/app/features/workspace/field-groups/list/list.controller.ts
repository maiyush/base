import {
  TABLE_PERMISSION,
  WorkspaceFieldGroupListValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceFieldGroupListUseCase from './list.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description: 'Lista todos os campos dentro de um FIELD_GROUP.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceFieldGroupListController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceFieldGroupListUseCase = getInstanceByToken(
      WorkspaceFieldGroupListUseCase,
    ),
  ) {}

  @GET({
    url: '/:slug/groups/:groupSlug/fields',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.VIEW_FIELD,
        }),
      ],
      schema: SCHEMAS['GET /tables/{slug}/groups/{groupSlug}/fields'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceFieldGroupListValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params
    const result = await this.useCase.execute({
      ...params,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
