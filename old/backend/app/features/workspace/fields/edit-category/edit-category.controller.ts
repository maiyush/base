import {
  TABLE_PERMISSION,
  WorkspaceFieldEditCategoryValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceFieldEditCategoryUseCase from './edit-category.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Renomear ou mover opção de categoria',
    description:
      'Renomeia e/ou move uma opção de categoria (com os descendentes) para outro pai ou outra posição. Os registros guardam o id da opção e não mudam.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceFieldEditCategoryController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceFieldEditCategoryUseCase = getInstanceByToken(
      WorkspaceFieldEditCategoryUseCase,
    ),
  ) {}

  @PATCH({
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
        SCHEMAS['PATCH /tables/{slug}/fields/{_id}/category/{categoryId}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceFieldEditCategoryValidator,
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
