import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorUserGroupListUseCase from './list.use-case'

@Controller({
  route: 'user-group',
})
export default class AdministratorUserGroupListController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorUserGroupListUseCase = getInstanceByToken(
      AdministratorUserGroupListUseCase,
    ),
  ) {}

  @GET({
    url: '',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        // Sem `MANAGE_USER_GROUPS` de proposito: a lista alimenta os seletores
        // de binding, os multi-selects de grupo e a visibilidade de campo de
        // todo autenticado.
      ],
      schema: SCHEMAS['GET /user-group'],
    },
  })
  async handle(request: FastifyRequest, response: FastifyReply): Promise<void> {
    const result = await this.useCase.execute({
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
