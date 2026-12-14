import {
  AREA_CAPABILITY,
  AdministratorSettingTestConnectionValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import AdministratorSettingTestConnectionUseCase from './test-connection.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Testar conexão de armazenamento ou e-mail',
    description:
      'Confere a configuração salva: `storage` prepara o bucket, grava e apaga um arquivo de teste; `email` conecta e autentica no SMTP sem enviar nada. Responde 200 com `success` e a mensagem do resultado.',
  },
})

@Controller({
  route: '/setting',
})
export default class AdministratorSettingTestConnectionController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorSettingTestConnectionUseCase = getInstanceByToken(
      AdministratorSettingTestConnectionUseCase,
    ),
  ) {}

  @POST({
    url: '/test-connection',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        RateLimitMiddleware.hook(LIMITER.settingTestConnection),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_SETTINGS),
      ],
      schema: SCHEMAS['POST /setting/test-connection'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AdministratorSettingTestConnectionValidator>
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
