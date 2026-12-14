import {
  AREA_CAPABILITY,
  AdministratorUserGroupUnarchiveValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorUserGroupUnarchiveUseCase from './unarchive.use-case'

@Controller({
  route: '/user-group',
})
export default class AdministratorUserGroupUnarchiveController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorUserGroupUnarchiveUseCase = getInstanceByToken(
      AdministratorUserGroupUnarchiveUseCase,
    ),
  ) {}

  @PATCH({
    url: '/:_id/unarchive',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_USER_GROUPS),
      ],
      schema: SCHEMAS['PATCH /user-group/{_id}/unarchive'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof AdministratorUserGroupUnarchiveValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params

    const result = await this.useCase.execute({
      ...params,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(204).send()
  }
}
