import { BpmProcessRemoveValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, DELETE, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { bpmModelerGuards } from '#extensions/core/tools/bpm-modeler/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import BpmModelerProcessRemoveUseCase from './remove.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Excluir processo definitivamente',
    description: 'Só o que já está na lixeira.',
  },
})

@Controller({ route: '/tools' })
export default class BpmModelerProcessRemoveController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: BpmModelerProcessRemoveUseCase = getInstanceByToken(
      BpmModelerProcessRemoveUseCase,
    ),
  ) {}

  @DELETE({
    url: '/bpm-modeler/:_id',
    options: {
      onRequest: bpmModelerGuards,
      schema: SCHEMAS['DELETE /tools/bpm-modeler/{_id}'],
    },
  })
  async handle(
    request: FastifyRequest<ValidatedParams<typeof BpmProcessRemoveValidator>>,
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
