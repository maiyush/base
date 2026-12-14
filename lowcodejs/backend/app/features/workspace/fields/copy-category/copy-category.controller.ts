import {
  TABLE_PERMISSION,
  WorkspaceFieldCopyCategoryValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceFieldCopyCategoryUseCase from './copy-category.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Copiar opção de categoria',
    description:
      'Copia uma opção de categoria e os descendentes, com ids novos, para o fim de outro pai (ou da raiz). Os registros ficam só na original.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceFieldCopyCategoryController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceFieldCopyCategoryUseCase = getInstanceByToken(
      WorkspaceFieldCopyCategoryUseCase,
    ),
  ) {}

  @POST({
    url: '/:slug/fields/:_id/category/:categoryId/copy',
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
        SCHEMAS['POST /tables/{slug}/fields/{_id}/category/{categoryId}/copy'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceFieldCopyCategoryValidator,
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
