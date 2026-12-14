import {
  TABLE_PERMISSION,
  WorkspaceFieldCategoryPermissionsValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PUT } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceFieldCategoryPermissionsUseCase from './category-permissions.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Permissões da pasta',
    description:
      'Quem vê (`VIEW_ROW`) e quem edita (`UPDATE_ROW`) os itens de uma pasta do layout Documentos. Ação ausente ou `null` herda da pasta pai; um item fica visível se alguma das pastas dele libera. O dono da tabela e quem tem privilégio passam direto. Pede UPDATE_TABLE, como as permissões da tabela.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceFieldCategoryPermissionsController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceFieldCategoryPermissionsUseCase = getInstanceByToken(
      WorkspaceFieldCategoryPermissionsUseCase,
    ),
  ) {}

  @PUT({
    url: '/:slug/fields/:_id/category/:categoryId/permissions',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_TABLE,
        }),
      ],
      schema:
        SCHEMAS[
          'PUT /tables/{slug}/fields/{_id}/category/{categoryId}/permissions'
        ],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceFieldCategoryPermissionsValidator,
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
