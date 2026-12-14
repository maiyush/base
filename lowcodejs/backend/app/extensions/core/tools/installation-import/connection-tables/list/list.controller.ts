import { InstallationImportConnectionTablesValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { installationImportGuards } from '#extensions/core/tools/installation-import/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import InstallationImportConnectionTableListUseCase from './list.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Listar as tabelas da instalação de origem',
    description:
      'Cabeçalho de cada tabela, com número de campos e contagem real de registros na coleção dinâmica.',
  },
})

@Controller({ route: '/tools/installation-import' })
export default class InstallationImportConnectionTableListController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: InstallationImportConnectionTableListUseCase = getInstanceByToken(
      InstallationImportConnectionTableListUseCase,
    ),
  ) {}

  @GET({
    url: '/connections/:id/tables',
    options: {
      onRequest: installationImportGuards,
      schema: SCHEMAS['GET /tools/installation-import/connections/{id}/tables'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof InstallationImportConnectionTablesValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { id } = request.params

    const result = await this.useCase.execute(
      id,
      AuthenticationMiddleware.actor(request),
    )

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
