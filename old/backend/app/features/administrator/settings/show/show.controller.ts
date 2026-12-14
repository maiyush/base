import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorSettingShowUseCase from './show.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Retorna todas as configurações do sistema incluindo locale, upload de arquivos e paginação',
  },
})

@Controller({
  route: '/setting',
})
export default class AdministratorSettingShowController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorSettingShowUseCase = getInstanceByToken(
      AdministratorSettingShowUseCase,
    ),
  ) {}

  @GET({
    url: '',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
      ],
      schema: SCHEMAS['GET /setting'],
    },
  })
  async handle(request: FastifyRequest, response: FastifyReply): Promise<void> {
    const result = await this.useCase.execute({
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.send(result.value)
  }
}
