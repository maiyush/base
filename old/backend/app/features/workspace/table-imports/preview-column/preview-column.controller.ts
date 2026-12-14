import {
  TABLE_PERMISSION,
  WorkspaceTableImportPreviewColumnValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceTableImportPreviewColumnUseCase from './preview-column.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Recalcular a análise de uma coluna',
    description:
      'Reagrupa os valores de uma única coluna com o tipo e o separador escolhidos. Existe para o wizard não reprocessar o arquivo inteiro a cada troca de dropdown, e porque a análise inicial não sabia se a coluna viraria Tags — sem o separador, o valor distinto é a célula inteira em vez dos tokens.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceTableImportPreviewColumnController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceTableImportPreviewColumnUseCase = getInstanceByToken(
      WorkspaceTableImportPreviewColumnUseCase,
    ),
  ) {}

  @POST({
    url: '/imports/:importId/columns/:columnIndex/preview',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.CREATE_TABLE,
        }),
      ],
      schema:
        SCHEMAS[
          'POST /tables/imports/{importId}/columns/{columnIndex}/preview'
        ],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceTableImportPreviewColumnValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body } = request
    const result = await this.useCase.execute({
      ...params,
      ...body,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
