import { BpmProcessUpdateValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, PUT, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { bpmModelerGuards } from '#extensions/core/tools/bpm-modeler/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import BpmModelerProcessUpdateUseCase from './update.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Atualizar processo BPM',
    description: 'Troca título e XML; os elementos mapeados ficam como estão.',
  },
})

@Controller({ route: '/tools' })
export default class BpmModelerProcessUpdateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: BpmModelerProcessUpdateUseCase = getInstanceByToken(
      BpmModelerProcessUpdateUseCase,
    ),
  ) {}

  @PUT({
    url: '/bpm-modeler/:_id',
    options: {
      onRequest: bpmModelerGuards,
      schema: SCHEMAS['PUT /tools/bpm-modeler/{_id}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<typeof BpmProcessUpdateValidator, 'params' | 'body'>
    >,
    response: FastifyReply,
  ): Promise<FastifyReply> {
    const { params, body } = request
    const result = await this.useCase.execute(
      AuthenticationMiddleware.actor(request),
      params._id,
      body,
    )
    if (result.isLeft()) return this.http.sendError(response, result.value)
    return response.status(200).send(result.value)
  }
}
