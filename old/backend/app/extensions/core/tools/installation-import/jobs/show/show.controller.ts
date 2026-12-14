import { InstallationImportJobShowValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { installationImportGuards } from '#extensions/core/tools/installation-import/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import InstallationImportJobShowUseCase from './show.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Status, progresso e log de erros do job',
    description:
      'Rota de polling: devolve fase, progresso e uma prévia das falhas. O log completo fica em `/report`.',
  },
})

@Controller({ route: '/tools/installation-import' })
export default class InstallationImportJobShowController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: InstallationImportJobShowUseCase = getInstanceByToken(
      InstallationImportJobShowUseCase,
    ),
  ) {}

  @GET({
    url: '/jobs/:id',
    options: {
      onRequest: installationImportGuards,
      schema: SCHEMAS['GET /tools/installation-import/jobs/{id}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof InstallationImportJobShowValidator>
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
