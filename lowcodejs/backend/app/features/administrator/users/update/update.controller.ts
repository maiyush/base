import {
  AdministratorUserUpdateValidator,
  AREA_CAPABILITY,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorUserUpdateUseCase from './update.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Atualiza um usuário existente com novos dados, incluindo troca de senha opcional',
  },
})

@Controller({
  route: '/users',
})
export default class AdministratorUserUpdateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorUserUpdateUseCase = getInstanceByToken(
      AdministratorUserUpdateUseCase,
    ),
  ) {}

  @PATCH({
    url: '/:_id',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_USERS),
      ],
      schema: SCHEMAS['PATCH /users/{_id}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<typeof AdministratorUserUpdateValidator, 'params' | 'body'>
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
