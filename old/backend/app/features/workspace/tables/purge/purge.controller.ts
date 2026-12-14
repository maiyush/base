import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, DELETE, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceTablePurgeUseCase from './purge.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Exclui permanentemente todas as tabelas na lixeira, incluindo seus campos e coleções dinâmicas. Esta ação não pode ser desfeita.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceTablePurgeController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceTablePurgeUseCase = getInstanceByToken(
      WorkspaceTablePurgeUseCase,
    ),
  ) {}

  @DELETE({
    url: '/purge',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        // Sem guarda de tabela: a rota nao tem `:slug`, e o guard negava
        // TABLE_REQUIRED a todo dono nao privilegiado. O use-case so
        // mexe nas tabelas de que o ator e dono.
      ],
      schema: SCHEMAS['DELETE /tables/purge'],
    },
  })
  async handle(request: FastifyRequest, response: FastifyReply): Promise<void> {
    const result = await this.useCase.execute({
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
