import {
  ROLE,
  AdministratorUserMetadataGroupReorderValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, PATCH, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorUserMetadataGroupReorderUseCase from './reorder.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description: 'Stores the position of each group given. MASTER only.',
  },
})

@Controller()
export default class AdministratorUserMetadataGroupReorderController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorUserMetadataGroupReorderUseCase = getInstanceByToken(
      AdministratorUserMetadataGroupReorderUseCase,
    ),
  ) {}

  @PATCH({
    url: '/user-metadata-groups/reorder',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RoleMiddleware.hook([ROLE.MASTER]),
      ],
      schema: SCHEMAS['PATCH /user-metadata-groups/reorder'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AdministratorUserMetadataGroupReorderValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const body = request.body

    const result = await this.useCase.execute({
      ...body,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(204).send()
  }
}
