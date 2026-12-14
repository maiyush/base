import { SetupStepSubmitEmailValidator, ROLE } from '@lowcodejs/shared'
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

import SetupStepSubmitEmailUseCase from './submit-email.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Configurar provedor de email SMTP no setup wizard',
    description:
      'Define as credenciais SMTP para envio de emails. Etapa 8 (final) do setup wizard. Todos os campos são opcionais.',
  },
})

@Controller({
  route: '/setup',
})
export default class SetupStepSubmitEmailController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: SetupStepSubmitEmailUseCase = getInstanceByToken(
      SetupStepSubmitEmailUseCase,
    ),
  ) {}

  @PUT({
    url: '/step/email',
    options: {
      onRequest: [
        RateLimitMiddleware.hook(LIMITER.setupStep),
        SetupBootstrapMiddleware.hook(),
        AuthenticationMiddleware.hook({ optional: false }),
        RoleMiddleware.hook([ROLE.MASTER]),
      ],
      schema: SCHEMAS['PUT /setup/step/email'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof SetupStepSubmitEmailValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const payload = request.body
    const result = await this.useCase.execute({
      ...payload,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
