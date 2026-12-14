import {
  TABLE_PERMISSION,
  WorkspaceFieldArchiveValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceFieldArchiveUseCase from './archive.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Envia um campo para a lixeira definindo trashed=true e desabilitando as propriedades de exibição, formulário, detalhe, filtro e obrigatoriedade. Reconstrói o schema da tabela.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceFieldArchiveController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceFieldArchiveUseCase = getInstanceByToken(
      WorkspaceFieldArchiveUseCase,
    ),
  ) {}

  @PATCH({
    url: '/:slug/fields/:_id/archive',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_FIELD,
        }),
      ],
      schema: SCHEMAS['PATCH /tables/{slug}/fields/{_id}/archive'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceFieldArchiveValidator>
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
