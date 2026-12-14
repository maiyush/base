import { BpmProcessShowValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { bpmModelerGuards } from '#extensions/core/tools/bpm-modeler/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import BpmModelerProcessShowUseCase from './show.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Detalhar processo BPM',
    description: 'Título, XML e os elementos já mapeados.',
  },
})

@Controller({ route: '/tools' })
export default class BpmModelerProcessShowController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: BpmModelerProcessShowUseCase = getInstanceByToken(
      BpmModelerProcessShowUseCase,
    ),
  ) {}

  @GET({
    url: '/bpm-modeler/:_id',
    options: {
      onRequest: bpmModelerGuards,
      schema: SCHEMAS['GET /tools/bpm-modeler/{_id}'],
    },
  })
  async handle(
    request: FastifyRequest<ValidatedParams<typeof BpmProcessShowValidator>>,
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
