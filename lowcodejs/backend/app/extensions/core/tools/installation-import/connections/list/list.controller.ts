import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import { installationImportGuards } from '#extensions/core/tools/installation-import/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import InstallationImportConnectionListUseCase from './list.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Listar as conexões de origem salvas',
    description:
      'Conexões são globais na instalação, não por ambiente: a mesma origem costuma alimentar vários workspaces.',
  },
})

@Controller({ route: '/tools/installation-import' })
export default class InstallationImportConnectionListController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: InstallationImportConnectionListUseCase = getInstanceByToken(
      InstallationImportConnectionListUseCase,
    ),
  ) {}

  @GET({
    url: '/connections',
    options: {
      onRequest: installationImportGuards,
      schema: SCHEMAS['GET /tools/installation-import/connections'],
    },
  })
  async handle(request: FastifyRequest, response: FastifyReply): Promise<void> {
    const result = await this.useCase.execute(
      AuthenticationMiddleware.actor(request),
    )

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
