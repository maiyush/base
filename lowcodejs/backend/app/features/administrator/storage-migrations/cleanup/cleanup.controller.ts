import {
  ROLE,
  AdministratorStorageMigrationCleanupValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorStorageMigrationCleanupUseCase from './cleanup.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Limpa arquivos do driver antigo após migração',
    description:
      'Apaga fisicamente os arquivos que ficaram no driver antigo após a migração. Restrito ao MASTER.',
  },
})

@Controller({
  route: '/storage/migration',
})
export default class AdministratorStorageMigrationCleanupController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorStorageMigrationCleanupUseCase = getInstanceByToken(
      AdministratorStorageMigrationCleanupUseCase,
    ),
  ) {}

  @POST({
    url: '/cleanup',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RoleMiddleware.hook([ROLE.MASTER]),
      ],
      schema: SCHEMAS['POST /storage/migration/cleanup'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AdministratorStorageMigrationCleanupValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const payload = request.body

    const result = await this.useCase.execute({
      ...payload,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(202).send({ data: result.value })
  }
}
