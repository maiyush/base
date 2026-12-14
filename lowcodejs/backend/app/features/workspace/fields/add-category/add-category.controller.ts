import {
  TABLE_PERMISSION,
  WorkspaceFieldAddCategoryValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceFieldAddCategoryUseCase from './add-category.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Adicionar opção de categoria',
    description:
      'Adiciona uma nova opção de categoria a um campo do tipo CATEGORY, na raiz ou como filha de uma categoria existente.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceFieldAddCategoryController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceFieldAddCategoryUseCase = getInstanceByToken(
      WorkspaceFieldAddCategoryUseCase,
    ),
  ) {}

  @POST({
    url: '/:slug/fields/:_id/category',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_FIELD,
        }),
      ],
      schema: SCHEMAS['POST /tables/{slug}/fields/{_id}/category'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceFieldAddCategoryValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body: payload } = request
    const result = await this.useCase.execute({
      ...payload,
      ...params,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
