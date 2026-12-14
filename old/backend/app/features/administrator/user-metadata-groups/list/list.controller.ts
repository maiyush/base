import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorUserMetadataGroupListUseCase from './list.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Returns the active groups with their fields, by position. Any authenticated user reads the definition: the profile needs to render the fields.',
  },
})

@Controller()
export default class AdministratorUserMetadataGroupListController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorUserMetadataGroupListUseCase = getInstanceByToken(
      AdministratorUserMetadataGroupListUseCase,
    ),
  ) {}

  @GET({
    url: '/user-metadata-groups',
    options: {
      onRequest: [AuthenticationMiddleware.hook({ optional: false })],
      schema: SCHEMAS['GET /user-metadata-groups'],
    },
  })
  async handle(request: FastifyRequest, response: FastifyReply): Promise<void> {
    const result = await this.useCase.execute({
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
