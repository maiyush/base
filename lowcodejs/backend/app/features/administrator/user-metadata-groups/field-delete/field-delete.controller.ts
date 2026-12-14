import {
  ROLE,
  AdministratorUserMetadataGroupFieldDeleteValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, DELETE, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorUserMetadataGroupFieldDeleteUseCase from './field-delete.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Delete a user metadata group field',
    description:
      'Removes the field from the group. The values already stored in the users stay, but are no longer read. MASTER only.',
  },
})

@Controller()
export default class AdministratorUserMetadataGroupFieldDeleteController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorUserMetadataGroupFieldDeleteUseCase = getInstanceByToken(
      AdministratorUserMetadataGroupFieldDeleteUseCase,
    ),
  ) {}

  @DELETE({
    url: '/user-metadata-groups/:_id/fields/:slug',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RoleMiddleware.hook([ROLE.MASTER]),
      ],
      schema: SCHEMAS['DELETE /user-metadata-groups/{_id}/fields/{slug}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof AdministratorUserMetadataGroupFieldDeleteValidator>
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
