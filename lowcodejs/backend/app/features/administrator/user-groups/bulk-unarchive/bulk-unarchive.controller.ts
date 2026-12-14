import {
  AREA_CAPABILITY,
  AdministratorUserGroupBulkUnarchiveValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorUserGroupBulkUnarchiveUseCase from './bulk-unarchive.use-case'

@Controller({
  route: '/user-group',
})
export default class AdministratorUserGroupBulkUnarchiveController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorUserGroupBulkUnarchiveUseCase = getInstanceByToken(
      AdministratorUserGroupBulkUnarchiveUseCase,
    ),
  ) {}

  @PATCH({
    url: '/bulk-unarchive',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_USER_GROUPS),
      ],
      schema: SCHEMAS['PATCH /user-group/bulk-unarchive'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AdministratorUserGroupBulkUnarchiveValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const body = request.body

    const result = await this.useCase.execute({
      ...body,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
