import { BpmProcessApplyValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, POST, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { bpmModelerGuards } from '#extensions/core/tools/bpm-modeler/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import BpmModelerProcessApplyUseCase from './apply.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Aplicar o mapeamento',
    description:
      'Cria as tabelas das tarefas de usuário, grava os blocos de código nos métodos das tabelas de origem e persiste os elementos. Linhas com remove apagam o registro e o bloco; remapTo troca o id do elemento.',
  },
})

@Controller({ route: '/tools' })
export default class BpmModelerProcessApplyController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: BpmModelerProcessApplyUseCase = getInstanceByToken(
      BpmModelerProcessApplyUseCase,
    ),
  ) {}

  @POST({
    url: '/bpm-modeler/:_id/apply',
    options: {
      onRequest: bpmModelerGuards,
      schema: SCHEMAS['POST /tools/bpm-modeler/{_id}/apply'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<typeof BpmProcessApplyValidator, 'params' | 'body'>
    >,
    response: FastifyReply,
  ): Promise<FastifyReply> {
    const { params, body } = request
    const result = await this.useCase.execute(
      params._id,
      AuthenticationMiddleware.actor(request),
      body.rows,
    )
    if (result.isLeft()) return this.http.sendError(response, result.value)
    return response.status(200).send(result.value)
  }
}
