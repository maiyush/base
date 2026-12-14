import {
  TABLE_PERMISSION,
  WorkspaceFieldGroupUnarchiveValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceFieldGroupUnarchiveUseCase from './unarchive.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Restaura um campo dentro de um FIELD_GROUP da lixeira. Define trashed=false e reabilita as propriedades de exibição.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceFieldGroupUnarchiveController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceFieldGroupUnarchiveUseCase = getInstanceByToken(
      WorkspaceFieldGroupUnarchiveUseCase,
    ),
  ) {}

  @PATCH({
    url: '/:slug/groups/:groupSlug/fields/:fieldId/unarchive',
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
          'PATCH /tables/{slug}/groups/{groupSlug}/fields/{fieldId}/unarchive'
        ],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceFieldGroupUnarchiveValidator>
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
