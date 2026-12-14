import { BpmProcessTrashValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, PATCH, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { bpmModelerGuards } from '#extensions/core/tools/bpm-modeler/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import BpmModelerProcessTrashUseCase from './trash.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Enviar processo para a lixeira',
  },
})

@Controller({ route: '/tools' })
export default class BpmModelerProcessTrashController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: BpmModelerProcessTrashUseCase = getInstanceByToken(
      BpmModelerProcessTrashUseCase,
    ),
  ) {}

  @PATCH({
    url: '/bpm-modeler/:_id/trash',
    options: {
      onRequest: bpmModelerGuards,
      schema: SCHEMAS['PATCH /tools/bpm-modeler/{_id}/trash'],
    },
  })
  async handle(
    request: FastifyRequest<ValidatedParams<typeof BpmProcessTrashValidator>>,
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
