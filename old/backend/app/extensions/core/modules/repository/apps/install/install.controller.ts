import { RepositoryInstallValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, POST, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { repositoryInstallGuards } from '#extensions/core/modules/repository/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import RepositoryAppInstallUseCase from './install.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Instala um app do repositório criando as tabelas do pacote',
  },
})

@Controller({ route: '/e/core/repository' })
export default class RepositoryAppInstallController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: RepositoryAppInstallUseCase = getInstanceByToken(
      RepositoryAppInstallUseCase,
    ),
  ) {}

  @POST({
    url: '/install',
    options: {
      onRequest: repositoryInstallGuards,
      schema: SCHEMAS['POST /e/core/repository/install'],
    },
  })
  async handle(
    request: FastifyRequest<ValidatedBody<typeof RepositoryInstallValidator>>,
    response: FastifyReply,
  ): Promise<void> {
    const body = request.body
    const result = await this.useCase.execute({
      ...body,
      actor: AuthenticationMiddleware.actor(request),
    })
    if (result.isLeft()) return this.http.sendError(response, result.value)
    return response.status(201).send(result.value)
  }
}
