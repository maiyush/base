import { BpmProcessListValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedQuery } from '#core/validator'
import { bpmModelerGuards } from '#extensions/core/tools/bpm-modeler/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import BpmModelerProcessListUseCase from './list.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Listar processos BPM',
    description: 'Lista paginada dos processos, sem o XML de cada um.',
  },
})

@Controller({ route: '/tools' })
export default class BpmModelerProcessListController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: BpmModelerProcessListUseCase = getInstanceByToken(
      BpmModelerProcessListUseCase,
    ),
  ) {}

  @GET({
    url: '/bpm-modeler',
    options: {
      onRequest: bpmModelerGuards,
      schema: SCHEMAS['GET /tools/bpm-modeler'],
    },
  })
  async handle(
    request: FastifyRequest<ValidatedQuery<typeof BpmProcessListValidator>>,
    response: FastifyReply,
  ): Promise<FastifyReply> {
    const query = request.query
    const result = await this.useCase.execute(
      AuthenticationMiddleware.actor(request),
      query,
    )
    if (result.isLeft()) return this.http.sendError(response, result.value)
    return response.status(200).send(result.value)
  }
}
