import { BpmProcessRestoreValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, PATCH, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { bpmModelerGuards } from '#extensions/core/tools/bpm-modeler/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import BpmModelerProcessRestoreUseCase from './restore.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Restaurar processo da lixeira',
  },
})

@Controller({ route: '/tools' })
export default class BpmModelerProcessRestoreController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: BpmModelerProcessRestoreUseCase = getInstanceByToken(
      BpmModelerProcessRestoreUseCase,
    ),
  ) {}

  @PATCH({
    url: '/bpm-modeler/:_id/restore',
    options: {
      onRequest: bpmModelerGuards,
      schema: SCHEMAS['PATCH /tools/bpm-modeler/{_id}/restore'],
    },
  })
  async handle(
    request: FastifyRequest<ValidatedParams<typeof BpmProcessRestoreValidator>>,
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
