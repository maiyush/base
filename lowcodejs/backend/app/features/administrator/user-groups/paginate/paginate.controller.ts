import {
  AREA_CAPABILITY,
  AdministratorUserGroupPaginateValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import type { ValidatedQuery } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorUserGroupPaginateUseCase from './paginate.use-case'

@Controller({
  route: 'user-group',
})
export default class AdministratorUserGroupPaginateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorUserGroupPaginateUseCase = getInstanceByToken(
      AdministratorUserGroupPaginateUseCase,
    ),
  ) {}

  @GET({
    url: '/paginated',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_USER_GROUPS),
      ],
      schema: SCHEMAS['GET /user-group/paginated'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedQuery<typeof AdministratorUserGroupPaginateValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const query = request.query

    const result = await this.useCase.execute({
      ...query,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
