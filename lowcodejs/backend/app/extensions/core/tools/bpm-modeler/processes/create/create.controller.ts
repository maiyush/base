import { BpmProcessCreateValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, POST, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { bpmModelerGuards } from '#extensions/core/tools/bpm-modeler/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import BpmModelerProcessCreateUseCase from './create.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Criar processo BPM',
    description: 'Grava o título e o XML BPMN 2.0 desenhado no editor.',
  },
})

@Controller({ route: '/tools' })
export default class BpmModelerProcessCreateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: BpmModelerProcessCreateUseCase = getInstanceByToken(
      BpmModelerProcessCreateUseCase,
    ),
  ) {}

  @POST({
    url: '/bpm-modeler',
    options: {
      onRequest: bpmModelerGuards,
      schema: SCHEMAS['POST /tools/bpm-modeler'],
    },
  })
  async handle(
    request: FastifyRequest<ValidatedBody<typeof BpmProcessCreateValidator>>,
    response: FastifyReply,
  ): Promise<FastifyReply> {
    const body = request.body
    const result = await this.useCase.execute(
      AuthenticationMiddleware.actor(request),
      body,
    )
    if (result.isLeft()) return this.http.sendError(response, result.value)
    return response.status(201).send(result.value)
  }
}
