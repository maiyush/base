import { AdministratorUserMetadataGroupShowValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorUserMetadataGroupShowUseCase from './show.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Returns an active group with its fields. Any authenticated user.',
  },
})

@Controller()
export default class AdministratorUserMetadataGroupShowController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorUserMetadataGroupShowUseCase = getInstanceByToken(
      AdministratorUserMetadataGroupShowUseCase,
    ),
  ) {}

  @GET({
    url: '/user-metadata-groups/:_id',
    options: {
      onRequest: [AuthenticationMiddleware.hook({ optional: false })],
      schema: SCHEMAS['GET /user-metadata-groups/{_id}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof AdministratorUserMetadataGroupShowValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params

    const result = await this.useCase.execute({
      ...params,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
