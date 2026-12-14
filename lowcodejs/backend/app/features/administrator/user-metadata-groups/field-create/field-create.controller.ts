import {
  AdministratorUserMetadataFieldCreateValidator,
  ROLE,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, POST, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorUserMetadataGroupFieldCreateUseCase from './field-create.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Create a user metadata group field',
    description:
      'Adds a field at the end of the group. It takes only the types that fit the user (text, date, list and category). MASTER only.',
  },
})

@Controller()
export default class AdministratorUserMetadataGroupFieldCreateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorUserMetadataGroupFieldCreateUseCase = getInstanceByToken(
      AdministratorUserMetadataGroupFieldCreateUseCase,
    ),
  ) {}

  @POST({
    url: '/user-metadata-groups/:_id/fields',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RoleMiddleware.hook([ROLE.MASTER]),
      ],
      schema: SCHEMAS['POST /user-metadata-groups/{_id}/fields'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof AdministratorUserMetadataFieldCreateValidator,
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

    return response.status(201).send(result.value)
  }
}
