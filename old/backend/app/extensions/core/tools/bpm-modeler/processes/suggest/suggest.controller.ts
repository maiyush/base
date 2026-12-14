import { BpmProcessSuggestValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, POST, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { bpmModelerGuards } from '#extensions/core/tools/bpm-modeler/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import BpmModelerProcessSuggestUseCase from './suggest.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Sugerir o mapeamento por IA',
    description:
      'Manda os elementos do diagrama e a lista de tabelas ao provedor de IA configurado em Configurações e devolve uma sugestão por elemento, no mesmo formato do apply. 422 AI_NOT_CONFIGURED quando o assistente está desligado.',
  },
})

@Controller({ route: '/tools' })
export default class BpmModelerProcessSuggestController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: BpmModelerProcessSuggestUseCase = getInstanceByToken(
      BpmModelerProcessSuggestUseCase,
    ),
  ) {}

  @POST({
    url: '/bpm-modeler/:_id/suggest',
    options: {
      onRequest: bpmModelerGuards,
      schema: SCHEMAS['POST /tools/bpm-modeler/{_id}/suggest'],
    },
  })
  async handle(
    request: FastifyRequest<ValidatedParams<typeof BpmProcessSuggestValidator>>,
    response: FastifyReply,
  ): Promise<FastifyReply> {
    const params = request.params
    const result = await this.useCase.execute(
      AuthenticationMiddleware.actor(request),
      params._id,
    )
    if (result.isLeft()) return this.http.sendError(response, result.value)
    return response.status(200).send(result.value)
  }
}
