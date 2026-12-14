import {
  TABLE_PERMISSION,
  WorkspaceFieldGroupArchiveValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceFieldGroupArchiveUseCase from './archive.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Move um campo dentro de um FIELD_GROUP para a lixeira. Define trashed=true e desativa as propriedades de exibição.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceFieldGroupArchiveController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceFieldGroupArchiveUseCase = getInstanceByToken(
      WorkspaceFieldGroupArchiveUseCase,
    ),
  ) {}

  @POST({
    url: '/:slug/groups/:groupSlug/fields/:fieldId/archive',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_FIELD,
        }),
      ],
      schema:
        SCHEMAS[
          'POST /tables/{slug}/groups/{groupSlug}/fields/{fieldId}/archive'
        ],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceFieldGroupArchiveValidator>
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
