import {
  TABLE_PERMISSION,
  WorkspaceFileBatchStatusValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceFileBatchStatusUseCase from './status.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Estado de um lote de arquivos',
    description:
      'Contadores, situação e a lista de arquivos que falharam. Serve a primeira pintura da tela e quem recarregou a página; a aba aberta acompanha pelo socket.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceFileBatchStatusController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceFileBatchStatusUseCase = getInstanceByToken(
      WorkspaceFileBatchStatusUseCase,
    ),
  ) {}

  @GET({
    url: '/:slug/rows/imports/files/:batchId',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        // `CREATE_ROW`, and not `VIEW_ROW`: the two are independent bindings, and
        // the whole feature is gated on `CREATE_ROW`. Whoever has permission to
        // send the batch has to be able to follow their own batch.
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.CREATE_ROW,
        }),
      ],
      schema: SCHEMAS['GET /tables/{slug}/rows/imports/files/{batchId}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceFileBatchStatusValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params

    const result = await this.useCase.execute({
      ...params,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
