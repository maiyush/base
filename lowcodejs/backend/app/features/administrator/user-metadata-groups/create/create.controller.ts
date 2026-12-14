import {
  AdministratorUserMetadataGroupCreateValidator,
  ROLE,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, POST, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorUserMetadataGroupCreateUseCase from './create.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Creates an empty group at the end of the list. The slug is born from the name and never changes: it is the key of the values stored in the user. MASTER only.',
  },
})

@Controller()
export default class AdministratorUserMetadataGroupCreateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorUserMetadataGroupCreateUseCase = getInstanceByToken(
      AdministratorUserMetadataGroupCreateUseCase,
    ),
  ) {}

  @POST({
    url: '/user-metadata-groups',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RoleMiddleware.hook([ROLE.MASTER]),
      ],
      schema: SCHEMAS['POST /user-metadata-groups'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AdministratorUserMetadataGroupCreateValidator>
    >,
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
