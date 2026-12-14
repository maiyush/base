import {
  AREA_CAPABILITY,
  AdministratorUserBulkUpdateValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorUserBulkUpdateUseCase from './bulk-update.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    // Derived summary would read "Atualizar usuários em lote"; only the status changes.
    summary: 'Alterar o status de vários usuários',
    description: 'Ativa ou desativa em massa; o próprio autor fica de fora',
  },
})

@Controller({
  route: '/users',
})
export default class AdministratorUserBulkUpdateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorUserBulkUpdateUseCase = getInstanceByToken(
      AdministratorUserBulkUpdateUseCase,
    ),
  ) {}

  @PATCH({
    url: '/bulk-update',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_USERS),
      ],
      schema: SCHEMAS['PATCH /users/bulk-update'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AdministratorUserBulkUpdateValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const body = request.body

    const result = await this.useCase.execute({
      ids: body.ids,
      status: body.status,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
