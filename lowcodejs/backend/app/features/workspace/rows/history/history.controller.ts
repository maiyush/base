import {
  TABLE_PERMISSION,
  WorkspaceRowHistoryValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowHistoryUseCase from './history.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Histórico do registro',
    description:
      'As mudanças do registro registradas na auditoria (criação, edição, lixeira, restauração), da mais nova à mais antiga, até 100. Quem não vê o registro recebe 404.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowHistoryController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowHistoryUseCase = getInstanceByToken(
      WorkspaceRowHistoryUseCase,
    ),
  ) {}

  @GET({
    url: '/:slug/rows/:_id/history',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.VIEW_ROW,
        }),
      ],
      schema: SCHEMAS['GET /tables/{slug}/rows/{_id}/history'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceRowHistoryValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params
    const result = await this.useCase.execute({
      ...params,
      actor: AuthenticationMiddleware.actor(request),
      locale: request.locale,
      isOwner: request.ownership?.isOwner,
      isAdministrator: request.ownership?.isAdministrator,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
