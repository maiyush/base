import { BpmProcessAnalyzeValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, POST, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { bpmModelerGuards } from '#extensions/core/tools/bpm-modeler/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import BpmModelerProcessAnalyzeUseCase from './analyze.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Analisar o diagrama',
    description:
      'Lê o XML salvo, cruza com os elementos já mapeados e devolve uma linha por elemento com o estado (new, mapped, changed, missing) e a tarefa de usuário a montante.',
  },
})

@Controller({ route: '/tools' })
export default class BpmModelerProcessAnalyzeController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: BpmModelerProcessAnalyzeUseCase = getInstanceByToken(
      BpmModelerProcessAnalyzeUseCase,
    ),
  ) {}

  @POST({
    url: '/bpm-modeler/:_id/analyze',
    options: {
      onRequest: bpmModelerGuards,
      schema: SCHEMAS['POST /tools/bpm-modeler/{_id}/analyze'],
    },
  })
  async handle(
    request: FastifyRequest<ValidatedParams<typeof BpmProcessAnalyzeValidator>>,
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
