import { SetupStepSubmitNameValidator, ROLE } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PUT } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import { SetupBootstrapMiddleware } from '#middleware/setup-bootstrap.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import SetupStepSubmitNameUseCase from './submit-name.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Configurar nome do sistema e locale no setup wizard',
    description:
      'Define o nome do sistema e o idioma. Etapa 2 do setup wizard.',
  },
})

@Controller({
  route: '/setup',
})
export default class SetupStepSubmitNameController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: SetupStepSubmitNameUseCase = getInstanceByToken(
      SetupStepSubmitNameUseCase,
    ),
  ) {}

  @PUT({
    url: '/step/name',
    options: {
      onRequest: [
        RateLimitMiddleware.hook(LIMITER.setupStep),
        SetupBootstrapMiddleware.hook(),
        AuthenticationMiddleware.hook({ optional: false }),
        RoleMiddleware.hook([ROLE.MASTER]),
      ],
      schema: SCHEMAS['PUT /setup/step/name'],
    },
  })
  async handle(
    request: FastifyRequest<ValidatedBody<typeof SetupStepSubmitNameValidator>>,
    response: FastifyReply,
  ): Promise<void> {
    const payload = request.body
    const result = await this.useCase.execute({
      ...payload,
      // Owner of the default environment: the MASTER the `RoleMiddleware` already ensured.
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
