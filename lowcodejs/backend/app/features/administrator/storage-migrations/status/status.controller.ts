import { ROLE } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorStorageMigrationStatusUseCase from './status.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Status atual da migração de arquivos',
    description:
      'Retorna a quantidade de arquivos por driver, status de migração por arquivo e se um job está em andamento. Restrito ao usuário MASTER.',
  },
})

@Controller({
  route: '/storage/migration',
})
export default class AdministratorStorageMigrationStatusController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorStorageMigrationStatusUseCase = getInstanceByToken(
      AdministratorStorageMigrationStatusUseCase,
    ),
  ) {}

  @GET({
    url: '/status',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RoleMiddleware.hook([ROLE.MASTER]),
      ],
      schema: SCHEMAS['GET /storage/migration/status'],
    },
  })
  async handle(request: FastifyRequest, response: FastifyReply): Promise<void> {
    const result = await this.useCase.execute({ locale: request.locale })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send({ data: result.value })
  }
}
