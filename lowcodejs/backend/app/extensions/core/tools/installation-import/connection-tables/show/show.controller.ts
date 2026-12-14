import { InstallationImportConnectionTableValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { installationImportGuards } from '#extensions/core/tools/installation-import/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import InstallationImportConnectionTableShowUseCase from './show.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Introspecção detalhada de uma tabela da origem',
    description:
      'Campos normalizados para o IR (independente da versão da origem), com as opções dos campos de seleção e uma amostra de valores reais dos primeiros registros. Campos que não podem ser importados nesta versão vêm com o motivo em `unsupported`.',
  },
})

@Controller({ route: '/tools/installation-import' })
export default class InstallationImportConnectionTableShowController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: InstallationImportConnectionTableShowUseCase = getInstanceByToken(
      InstallationImportConnectionTableShowUseCase,
    ),
  ) {}

  @GET({
    url: '/connections/:id/tables/:table',
    options: {
      onRequest: installationImportGuards,
      schema:
        SCHEMAS[
          'GET /tools/installation-import/connections/{id}/tables/{table}'
        ],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof InstallationImportConnectionTableValidator,
        'params' | 'query'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const {
      params: { id, table },
      query: { sampleSize },
    } = request
    const result = await this.useCase.execute({
      connectionId: id,
      table,
      sampleSize,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
