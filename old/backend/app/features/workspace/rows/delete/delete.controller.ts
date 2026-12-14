import {
  TABLE_PERMISSION,
  WorkspaceRowDeleteValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, DELETE, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowDeleteUseCase from './delete.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Exclui permanentemente um registro de uma tabela. Esta ação não pode ser desfeita e remove todos os dados associados.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowDeleteController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowDeleteUseCase = getInstanceByToken(
      WorkspaceRowDeleteUseCase,
    ),
  ) {}

  @DELETE({
    url: '/:slug/rows/:_id',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.REMOVE_ROW,
        }),
      ],
      schema: SCHEMAS['DELETE /tables/{slug}/rows/{_id}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceRowDeleteValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params
    const result = await this.useCase.execute({
      ...params,
      actor: request.actor,
      locale: request.locale,
      __ownOnly: request.ownership?.ownOnly === true,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(204).send()
  }
}
