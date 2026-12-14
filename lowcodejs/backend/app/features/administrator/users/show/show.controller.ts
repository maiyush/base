import {
  AREA_CAPABILITY,
  AdministratorUserShowValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorUserShowUseCase from './show.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Retorna um usuário específico pelo seu ID (senha excluída da resposta)',
  },
})

@Controller({
  route: '/users',
})
export default class AdministratorUserShowController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorUserShowUseCase = getInstanceByToken(
      AdministratorUserShowUseCase,
    ),
  ) {}

  @GET({
    url: '/:_id',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_USERS),
      ],
      schema: SCHEMAS['GET /users/{_id}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof AdministratorUserShowValidator>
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
