import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorExtensionActiveUseCase from './active.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Lista extensões ativas (enabled + available)',
    description:
      'Retorna apenas extensões ativadas e disponíveis, sem manifestSnapshot. Disponível para qualquer usuário autenticado; usado pela sidebar e pelos slots.',
  },
})

@Controller({
  route: '/extensions',
})
export default class AdministratorExtensionActiveController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorExtensionActiveUseCase = getInstanceByToken(
      AdministratorExtensionActiveUseCase,
    ),
  ) {}

  @GET({
    url: '/active',
    options: {
      onRequest: [AuthenticationMiddleware.hook({ optional: false })],
      schema: SCHEMAS['GET /extensions/active'],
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
