import { ROLE } from '@lowcodejs/shared'
import { AdministratorStorageMigrationStartValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorStorageMigrationStartUseCase from './start.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Inicia migração de arquivos entre drivers',
    description:
      'Enfileira um job de background que copia todos os arquivos do driver antigo para o atual. Restrito ao usuário MASTER.',
  },
})

@Controller({
  route: '/storage/migration',
})
export default class AdministratorStorageMigrationStartController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorStorageMigrationStartUseCase = getInstanceByToken(
      AdministratorStorageMigrationStartUseCase,
    ),
  ) {}

  @POST({
    url: '/start',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RoleMiddleware.hook([ROLE.MASTER]),
      ],
      schema: SCHEMAS['POST /storage/migration/start'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AdministratorStorageMigrationStartValidator>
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
