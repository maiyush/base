import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { PUBLIC_ROUTE } from '#core/controllers'
import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import { repositoryPublishGuards } from '#extensions/core/modules/repository/_shared.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import RepositoryCatalogPublishUseCase from './publish.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Publica o catálogo de apps desta instalação (leitura pública)',
  },
})

@Controller({ route: '/e/core/repository' })
export default class RepositoryCatalogPublishController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: RepositoryCatalogPublishUseCase = getInstanceByToken(
      RepositoryCatalogPublishUseCase,
    ),
  ) {}

  /**
   * What the **central** installation serves. The counterpart of `/apps`, which is the
   * consumer side: `/apps` goes out fetching another installation's catalog, `/catalog`
   * publishes this one's.
   */
  @GET({
    url: '/catalog',
    options: {
      config: PUBLIC_ROUTE,
      onRequest: repositoryPublishGuards,
      schema: SCHEMAS['GET /e/core/repository/catalog'],
    },
  })
  async handle(request: FastifyRequest, response: FastifyReply): Promise<void> {
    const result = await this.useCase.execute({ locale: request.locale })
    if (result.isLeft()) return this.http.sendError(response, result.value)
    return response.status(200).send(result.value)
  }
}
