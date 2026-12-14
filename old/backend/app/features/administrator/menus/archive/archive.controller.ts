import {
  AREA_CAPABILITY,
  AdministratorMenuArchiveValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorMenuArchiveUseCase from './archive.use-case'

@Controller({
  route: '/menu',
})
export default class AdministratorMenuArchiveController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorMenuArchiveUseCase = getInstanceByToken(
      AdministratorMenuArchiveUseCase,
    ),
  ) {}

  @PATCH({
    url: '/:_id/archive',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_MENU),
      ],
      schema: SCHEMAS['PATCH /menu/{_id}/archive'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof AdministratorMenuArchiveValidator>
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
