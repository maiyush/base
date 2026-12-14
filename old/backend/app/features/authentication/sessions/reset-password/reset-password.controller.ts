import {
  AuthenticationSessionResetPasswordValidator,
  SESSION_SCOPE,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PUT } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import AuthenticationSessionResetPasswordUseCase from './reset-password.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Atualizar senha após recuperação',
    description:
      'Atualiza a senha do usuário identificado pela sessão de recuperação (definida após a validação do código; uma sessão de uso normal recebe 403) e enfileira um email de confirmação (efeito colateral). Retorna 204 sem corpo',
  },
})

@Controller({
  route: 'authentication',
})
export default class AuthenticationSessionResetPasswordController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AuthenticationSessionResetPasswordUseCase = getInstanceByToken(
      AuthenticationSessionResetPasswordUseCase,
    ),
  ) {}

  @PUT({
    url: '/recovery/update-password',
    options: {
      onRequest: [
        // Only the session born from the code validation gets in here. A session of
        // normal use does not do: changing the password through it would be changing the
        // credential without presenting any proof of possession — a browser
        // left open was enough.
        AuthenticationMiddleware.hook({
          optional: false,
          scope: SESSION_SCOPE.PASSWORD_RECOVERY,
        }),
        RateLimitMiddleware.hook(LIMITER.passwordReset),
      ],
      schema: SCHEMAS['PUT /authentication/recovery/update-password'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AuthenticationSessionResetPasswordValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const body = request.body

    const result = await this.useCase.execute({
      ...body,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(204).send()
  }
}
