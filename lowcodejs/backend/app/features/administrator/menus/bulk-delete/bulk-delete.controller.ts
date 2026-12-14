import {
  AREA_CAPABILITY,
  AdministratorMenuBulkDeleteValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, DELETE, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorMenuBulkDeleteUseCase from './bulk-delete.use-case'

@Controller({
  route: '/menu',
})
export default class AdministratorMenuBulkDeleteController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorMenuBulkDeleteUseCase = getInstanceByToken(
      AdministratorMenuBulkDeleteUseCase,
    ),
  ) {}

  @DELETE({
    url: '/bulk-delete',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_MENU),
      ],
      schema: SCHEMAS['DELETE /menu/bulk-delete'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AdministratorMenuBulkDeleteValidator>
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
