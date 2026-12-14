import {
  TABLE_PERMISSION,
  WorkspaceTableImportStatusValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceTableImportStatusUseCase from './status.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Progresso da importação',
    description:
      'Estado atual da sessão de importação. É o par do Socket.IO, não um substituto: o socket serve a aba aberta, e esta rota serve quem fechou o navegador no meio e voltou, além do estado inicial da própria tela antes do primeiro evento.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceTableImportStatusController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceTableImportStatusUseCase = getInstanceByToken(
      WorkspaceTableImportStatusUseCase,
    ),
  ) {}

  @GET({
    url: '/imports/:importId',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.CREATE_TABLE,
        }),
      ],
      schema: SCHEMAS['GET /tables/imports/{importId}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceTableImportStatusValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params

    const result = await this.useCase.execute({
      importId: params.importId,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
