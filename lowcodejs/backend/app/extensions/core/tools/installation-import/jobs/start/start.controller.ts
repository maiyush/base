import { InstallationImportJobStartValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, POST, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { installationImportGuards } from '#extensions/core/tools/installation-import/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import InstallationImportJobStartUseCase from './start.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Disparar a importação',
    description:
      'Cria o job e o enfileira. Responde 202 imediatamente: a importação corre em segundo plano e o progresso é consultado em `/jobs/:id`. Plano com pendências é recusado aqui, antes de o job existir. Modo `merge`: nada é apagado no destino, e reexecutar o mesmo plano faz upsert pela chave `_source`.',
  },
})

@Controller({ route: '/tools/installation-import' })
export default class InstallationImportJobStartController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: InstallationImportJobStartUseCase = getInstanceByToken(
      InstallationImportJobStartUseCase,
    ),
  ) {}

  @POST({
    url: '/plans/:id/apply',
    options: {
      onRequest: installationImportGuards,
      schema: SCHEMAS['POST /tools/installation-import/plans/{id}/apply'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof InstallationImportJobStartValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { id } = request.params

    const result = await this.useCase.execute({
      planId: id,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(202).send(result.value)
  }
}
