import { InstallationImportPlanShowValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { installationImportGuards } from '#extensions/core/tools/installation-import/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import InstallationImportPlanShowUseCase from './show.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Ler um plano de migração',
  },
})

@Controller({ route: '/tools/installation-import' })
export default class InstallationImportPlanShowController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: InstallationImportPlanShowUseCase = getInstanceByToken(
      InstallationImportPlanShowUseCase,
    ),
  ) {}

  @GET({
    url: '/plans/:id',
    options: {
      onRequest: installationImportGuards,
      schema: SCHEMAS['GET /tools/installation-import/plans/{id}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof InstallationImportPlanShowValidator>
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
