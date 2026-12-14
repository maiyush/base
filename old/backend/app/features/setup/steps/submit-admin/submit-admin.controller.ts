import { SetupStepSubmitAdminValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { PUBLIC_ROUTE } from '#core/controllers'
import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import { SetupBootstrapMiddleware } from '#middleware/setup-bootstrap.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import SessionService from '#services/session/session.service'
import { LIMITER } from '#start/limiter'

import SetupStepSubmitAdminUseCase from './submit-admin.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Criar administrador MASTER no setup wizard',
    description:
      'Cria o primeiro usuário MASTER e autentica automaticamente. Etapa 1 do setup wizard.',
  },
})

@Controller({
  route: '/setup',
})
export default class SetupStepSubmitAdminController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly session: SessionService,
    private readonly useCase: SetupStepSubmitAdminUseCase = getInstanceByToken(
      SetupStepSubmitAdminUseCase,
    ),
  ) {}

  @POST({
    url: '/step/admin',
    options: {
      config: PUBLIC_ROUTE,
      onRequest: [
        RateLimitMiddleware.hook(LIMITER.setupStep),
        SetupBootstrapMiddleware.hook(),
      ],
      schema: SCHEMAS['POST /setup/step/admin'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof SetupStepSubmitAdminValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const payload = request.body

    const result = await this.useCase.execute({
      name: payload.name,
      email: payload.email,
      password: payload.password,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    const { user, ...status } = result.value
    const tokens = await this.session.createTokens(user, response)

    this.session.setActiveSession(response, user._id.toString(), { ...tokens })

    return response.status(201).send(status)
  }
}
