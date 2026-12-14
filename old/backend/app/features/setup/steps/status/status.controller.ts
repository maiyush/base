import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { PUBLIC_ROUTE } from '#core/controllers'
import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import { SetupBootstrapMiddleware } from '#middleware/setup-bootstrap.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import SetupStepStatusUseCase from './status.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Verificar status do setup wizard',
    description:
      'Retorna se o setup foi concluído, a etapa atual e se já existe um administrador master',
  },
})

@Controller({
  route: '/setup',
})
export default class SetupStepStatusController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: SetupStepStatusUseCase = getInstanceByToken(
      SetupStepStatusUseCase,
    ),
    private readonly bootstrap: SetupBootstrapMiddleware = getInstanceByToken(
      SetupBootstrapMiddleware,
    ),
  ) {}

  @GET({
    url: '/status',
    options: {
      config: PUBLIC_ROUTE,
      // The response changes when the secret checks out: whoever tries a secret spends
      // quota (`LIMITER.setupStatus`); the query without a header passes free.
      onRequest: [RateLimitMiddleware.hook(LIMITER.setupStatus)],
      schema: SCHEMAS['GET /setup/status'],
    },
  })
  async handle(request: FastifyRequest, response: FastifyReply): Promise<void> {
    const result = await this.useCase.execute({
      authorized: this.bootstrap.authorizes(request),
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.send(result.value)
  }
}
