import {
  ROLE,
  AdministratorSettingTestStorageValidator,
} from '@lowcodejs/shared'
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

import AdministratorSettingTestStorageUseCase from './test-storage.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Testar conexão com o armazenamento S3',
    description:
      'Faz um HeadBucket com os valores do formulário, sem gravar. Credencial omitida usa a gravada; trocar o endereço exige informá-la de novo. Só MASTER.',
  },
})

@Controller({
  route: '/setting',
})
export default class AdministratorSettingTestStorageController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorSettingTestStorageUseCase = getInstanceByToken(
      AdministratorSettingTestStorageUseCase,
    ),
  ) {}

  @POST({
    url: '/test-storage',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RoleMiddleware.hook([ROLE.MASTER]),
        // Each test opens a connection to an external host: a short quota.
        RateLimitMiddleware.hook(LIMITER.settingTestStorage),
      ],
      schema: SCHEMAS['POST /setting/test-storage'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AdministratorSettingTestStorageValidator>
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
