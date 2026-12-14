import {
  AdministratorUserCreateValidator,
  AREA_CAPABILITY,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorUserCreateUseCase from './create.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Cria uma nova conta de usuário com nome, email, senha e atribui a um grupo',
  },
})

@Controller()
export default class AdministratorUserCreateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorUserCreateUseCase = getInstanceByToken(
      AdministratorUserCreateUseCase,
    ),
  ) {}

  @POST({
    url: '/users',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_USERS),
      ],
      schema: SCHEMAS['POST /users'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AdministratorUserCreateValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const body = request.body

    const result = await this.useCase.execute({
      ...body,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(201).send(result.value)
  }
}
