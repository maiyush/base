import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { PUBLIC_ROUTE } from '#core/controllers'
import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import HttpResponseService from '#services/http-response/http-response.service'

import PublicInstanceVersionUseCase from './version.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Versao em execucao',
    description:
      'Commit e data do build que esta no ar. Publico e sem autenticacao: e a resposta para "qual versao esta rodando", que ate aqui nao existia — as imagens sao publicadas so como `:latest`, entao nem a tag diz. Nao ha segredo aqui; o SHA de um repositorio nao amplia superficie nenhuma, e sem ele um upgrade nao tem como ser conferido.',
  },
})

@Controller({ route: '/version' })
export default class PublicInstanceVersionController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: PublicInstanceVersionUseCase = getInstanceByToken(
      PublicInstanceVersionUseCase,
    ),
  ) {}

  @GET({
    url: '',
    options: {
      config: PUBLIC_ROUTE,
      schema: SCHEMAS['GET /version'],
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
