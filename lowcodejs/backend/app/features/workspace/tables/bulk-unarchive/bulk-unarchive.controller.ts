import { WorkspaceTableBulkUnarchiveValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceTableBulkUnarchiveUseCase from './bulk-unarchive.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Restaura múltiplas tabelas da lixeira (trashed=false, trashedAt=null). Tabelas cujo slug já está em uso por uma tabela ativa são puladas e retornadas em "skipped".',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceTableBulkUnarchiveController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceTableBulkUnarchiveUseCase = getInstanceByToken(
      WorkspaceTableBulkUnarchiveUseCase,
    ),
  ) {}

  @PATCH({
    url: '/bulk-unarchive',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        // Sem guarda de tabela: a rota nao tem `:slug`, e o guard negava
        // TABLE_REQUIRED a todo dono nao privilegiado. O use-case so
        // mexe nas tabelas de que o ator e dono.
      ],
      schema: SCHEMAS['PATCH /tables/bulk-unarchive'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof WorkspaceTableBulkUnarchiveValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const body = request.body

    const result = await this.useCase.execute({
      ...body,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
