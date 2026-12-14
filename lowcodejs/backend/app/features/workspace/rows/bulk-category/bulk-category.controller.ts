import {
  TABLE_PERMISSION,
  WorkspaceRowBulkCategoryValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowBulkCategoryUseCase from './bulk-category.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Coloca (`addIds`) e tira (`removeIds`) vários registros de opções de um campo CATEGORY sem mexer nas outras opções de cada um: as pastas do estilo Documentos, onde um item fica em várias pastas. Cada registro passa pela atualização individual; os que falham voltam em `errors` (id -> code) e não abortam o lote.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowBulkCategoryController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowBulkCategoryUseCase = getInstanceByToken(
      WorkspaceRowBulkCategoryUseCase,
    ),
  ) {}

  @PATCH({
    url: '/:slug/rows/bulk-category',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_ROW,
        }),
      ],
      schema: SCHEMAS['PATCH /tables/{slug}/rows/bulk-category'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceRowBulkCategoryValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body } = request
    const result = await this.useCase.execute({
      ...params,
      ...body,
      actor: request.actor,
      locale: request.locale,
      __ownOnly: request.ownership?.ownOnly === true,
      __isOwner: request.ownership?.isOwner,
      __isAdministrator: request.ownership?.isAdministrator,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
