import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { PUBLIC_ROUTE } from '#core/controllers'
import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import HttpResponseService from '#services/http-response/http-response.service'

import PublicInstanceDiscoveryUseCase from './discovery.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Descoberta da instalacao',
    description:
      'Diz o que esta instalacao e e onde fica o endpoint MCP dela. Publico e sem autenticacao: e o que permite apontar um agente para qualquer instalacao LowCodeJS sem saber de antemao como ela esta montada. Nao lista quadro, usuario nem ambiente — descoberta e sobre a instalacao, e o que ha dentro dela continua exigindo credencial.',
  },
})

@Controller({ route: '.well-known' })
export default class PublicInstanceDiscoveryController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: PublicInstanceDiscoveryUseCase = getInstanceByToken(
      PublicInstanceDiscoveryUseCase,
    ),
  ) {}

  @GET({
    url: '/lowcodejs.json',
    options: {
      config: PUBLIC_ROUTE,
      schema: SCHEMAS['GET /.well-known/lowcodejs.json'],
    },
  })
  async handle(
    _request: FastifyRequest,
    response: FastifyReply,
  ): Promise<void> {
    const result = await this.useCase.execute()

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
