import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import { passwordsGuards } from '#extensions/apps/modules/passwords/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import PasswordsChannelListUseCase from './list.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Lista os canais de senhas visíveis ao usuário',
  },
})

@Controller({ route: '/e/apps/passwords' })
export default class PasswordsChannelListController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: PasswordsChannelListUseCase = getInstanceByToken(
      PasswordsChannelListUseCase,
    ),
  ) {}

  @GET({
    url: '/channels',
    options: {
      onRequest: passwordsGuards,
      schema: SCHEMAS['GET /e/apps/passwords/channels'],
    },
  })
  async handle(request: FastifyRequest, response: FastifyReply): Promise<void> {
    const result = await this.useCase.execute(
      AuthenticationMiddleware.actor(request),
    )
    if (result.isLeft()) return this.http.sendError(response, result.value)
    return response.status(200).send(result.value)
  }
}
