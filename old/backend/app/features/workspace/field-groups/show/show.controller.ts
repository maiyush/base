import {
  TABLE_PERMISSION,
  WorkspaceFieldGroupShowValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceFieldGroupShowUseCase from './show.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description: 'Recupera um campo específico por ID de um FIELD_GROUP.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceFieldGroupShowController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceFieldGroupShowUseCase = getInstanceByToken(
      WorkspaceFieldGroupShowUseCase,
    ),
  ) {}

  @GET({
    url: '/:slug/groups/:groupSlug/fields/:fieldId',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.VIEW_FIELD,
        }),
      ],
      schema: SCHEMAS['GET /tables/{slug}/groups/{groupSlug}/fields/{fieldId}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceFieldGroupShowValidator>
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
