import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import { repositoryReadGuards } from '#extensions/core/modules/repository/_shared.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import RepositoryAppListUseCase from './list.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Lista os apps publicados no repositório configurado',
  },
})

@Controller({ route: '/e/core/repository' })
export default class RepositoryAppListController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: RepositoryAppListUseCase = getInstanceByToken(
      RepositoryAppListUseCase,
    ),
  ) {}

  @GET({
    url: '/apps',
    options: {
      onRequest: repositoryReadGuards,
      schema: SCHEMAS['GET /e/core/repository/apps'],
    },
  })
  async handle(request: FastifyRequest, response: FastifyReply): Promise<void> {
    const result = await this.useCase.execute({ locale: request.locale })
    if (result.isLeft()) return this.http.sendError(response, result.value)
    return response.status(200).send(result.value)
  }
}
