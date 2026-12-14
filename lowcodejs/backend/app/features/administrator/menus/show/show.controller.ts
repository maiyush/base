import {
  AREA_CAPABILITY,
  AdministratorMenuShowValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorMenuShowUseCase from './show.use-case'

@Controller({
  route: '/menu',
})
export default class AdministratorMenuShowController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorMenuShowUseCase = getInstanceByToken(
      AdministratorMenuShowUseCase,
    ),
  ) {}

  @GET({
    url: '/:_id',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_MENU),
      ],
      schema: SCHEMAS['GET /menu/{_id}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof AdministratorMenuShowValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params

    const result = await this.useCase.execute({
      ...params,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
