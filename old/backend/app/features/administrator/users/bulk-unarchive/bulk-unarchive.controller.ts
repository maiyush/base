import {
  AREA_CAPABILITY,
  AdministratorUserBulkUnarchiveValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorUserBulkUnarchiveUseCase from './bulk-unarchive.use-case'

@Controller({
  route: '/users',
})
export default class AdministratorUserBulkUnarchiveController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorUserBulkUnarchiveUseCase = getInstanceByToken(
      AdministratorUserBulkUnarchiveUseCase,
    ),
  ) {}

  @PATCH({
    url: '/bulk-unarchive',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_USERS),
      ],
      schema: SCHEMAS['PATCH /users/bulk-unarchive'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AdministratorUserBulkUnarchiveValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const body = request.body

    const result = await this.useCase.execute({
      ...body,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
