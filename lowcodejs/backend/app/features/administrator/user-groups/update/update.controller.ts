import {
  AdministratorUserGroupUpdateValidator,
  AREA_CAPABILITY,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorUserGroupUpdateUseCase from './update.use-case'

@Controller({
  route: '/user-group',
})
export default class AdministratorUserGroupUpdateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorUserGroupUpdateUseCase = getInstanceByToken(
      AdministratorUserGroupUpdateUseCase,
    ),
  ) {}

  @PATCH({
    url: '/:_id',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_USER_GROUPS),
      ],
      schema: SCHEMAS['PATCH /user-group/{_id}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof AdministratorUserGroupUpdateValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body: payload } = request
    const result = await this.useCase.execute({
      ...params,
      ...payload,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
