import {
  TABLE_PERMISSION,
  WorkspaceFieldDeleteCategoryValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, DELETE, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceFieldDeleteCategoryUseCase from './delete-category.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Excluir opção de categoria',
    description:
      'Remove uma opção de categoria (e seus descendentes) da árvore de um campo do tipo CATEGORY e desvincula a referência de todos os registros que a utilizam.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceFieldDeleteCategoryController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceFieldDeleteCategoryUseCase = getInstanceByToken(
      WorkspaceFieldDeleteCategoryUseCase,
    ),
  ) {}

  @DELETE({
    url: '/:slug/fields/:_id/category/:categoryId',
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
        SCHEMAS['DELETE /tables/{slug}/fields/{_id}/category/{categoryId}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceFieldDeleteCategoryValidator>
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
