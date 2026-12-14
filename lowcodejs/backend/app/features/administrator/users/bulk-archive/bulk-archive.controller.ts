import {
  AREA_CAPABILITY,
  AdministratorUserBulkArchiveValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorUserBulkArchiveUseCase from './bulk-archive.use-case'

@Controller({
  route: '/users',
})
export default class AdministratorUserBulkArchiveController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorUserBulkArchiveUseCase = getInstanceByToken(
      AdministratorUserBulkArchiveUseCase,
    ),
  ) {}

  @PATCH({
    url: '/bulk-archive',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_USERS),
      ],
      schema: SCHEMAS['PATCH /users/bulk-archive'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AdministratorUserBulkArchiveValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const body = request.body

    const result = await this.useCase.execute({
      ids: body.ids,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
