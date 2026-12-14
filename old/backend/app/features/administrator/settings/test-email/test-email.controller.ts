import { ROLE, AdministratorSettingTestEmailValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import AdministratorSettingTestEmailUseCase from './test-email.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Testar conexão com o servidor SMTP',
    description:
      'Conecta, negocia TLS e autentica no SMTP com os valores do formulário, sem enviar e-mail nem gravar. Senha omitida usa a gravada; trocar o servidor exige informá-la de novo. Só MASTER.',
  },
})

@Controller({
  route: '/setting',
})
export default class AdministratorSettingTestEmailController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorSettingTestEmailUseCase = getInstanceByToken(
      AdministratorSettingTestEmailUseCase,
    ),
  ) {}

  @POST({
    url: '/test-email',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RoleMiddleware.hook([ROLE.MASTER]),
        // Each test opens a connection to an external host: a short quota.
        RateLimitMiddleware.hook(LIMITER.settingTestEmail),
      ],
      schema: SCHEMAS['POST /setting/test-email'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AdministratorSettingTestEmailValidator>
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
