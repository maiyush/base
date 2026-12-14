import {
  TABLE_PERMISSION,
  WorkspaceFieldUnarchiveValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceFieldUnarchiveUseCase from './unarchive.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Restaura um campo da lixeira definindo trashed=false e reabilitando as propriedades de exibição, formulário, detalhe e filtro. Reconstrói o schema da tabela.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceFieldUnarchiveController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceFieldUnarchiveUseCase = getInstanceByToken(
      WorkspaceFieldUnarchiveUseCase,
    ),
  ) {}

  @PATCH({
    url: '/:slug/fields/:_id/unarchive',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_FIELD,
        }),
      ],
      schema: SCHEMAS['PATCH /tables/{slug}/fields/{_id}/unarchive'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceFieldUnarchiveValidator>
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
