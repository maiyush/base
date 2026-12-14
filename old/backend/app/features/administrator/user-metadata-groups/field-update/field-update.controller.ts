import {
  AdministratorUserMetadataFieldUpdateValidator,
  ROLE,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, PATCH, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorUserMetadataGroupFieldUpdateUseCase from './field-update.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Update a user metadata group field',
    description:
      'Changes the field configuration and, with position, its place in the group. Slug and type do not change. MASTER only.',
  },
})

@Controller()
export default class AdministratorUserMetadataGroupFieldUpdateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorUserMetadataGroupFieldUpdateUseCase = getInstanceByToken(
      AdministratorUserMetadataGroupFieldUpdateUseCase,
    ),
  ) {}

  @PATCH({
    url: '/user-metadata-groups/:_id/fields/:slug',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RoleMiddleware.hook([ROLE.MASTER]),
      ],
      schema: SCHEMAS['PATCH /user-metadata-groups/{_id}/fields/{slug}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof AdministratorUserMetadataFieldUpdateValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body } = request

    const result = await this.useCase.execute({
      ...params,
      ...body,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
