import {
  TABLE_PERMISSION,
  WorkspaceFieldDeleteValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, DELETE, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceFieldDeleteUseCase from './delete.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Exclui permanentemente um campo que está na lixeira. O campo deve estar na lixeira antes da exclusão permanente. Suporta exclusão de campos dentro de grupos via query param group.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceFieldDeleteController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceFieldDeleteUseCase = getInstanceByToken(
      WorkspaceFieldDeleteUseCase,
    ),
  ) {}

  @DELETE({
    url: '/:slug/fields/:_id',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.REMOVE_FIELD,
        }),
      ],
      schema: SCHEMAS['DELETE /tables/{slug}/fields/{_id}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<typeof WorkspaceFieldDeleteValidator, 'params' | 'query'>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, query } = request
    const result = await this.useCase.execute({
      ...params,
      ...query,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(204).send()
  }
}
