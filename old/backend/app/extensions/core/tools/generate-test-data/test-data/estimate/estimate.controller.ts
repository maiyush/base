import { GenerateTestDataEstimateValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, POST, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { generateTestDataGuards } from '#extensions/core/tools/generate-test-data/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import GenerateTestDataTestDataEstimateUseCase from './estimate.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Estimar geração de dados de teste',
    description:
      'Calcula, sem gerar nada, o tamanho médio por linha, quantos registros serão inseridos de verdade (teto por orçamento de bytes) x simulados, o espaço estimado e avisos de impacto.',
  },
})

@Controller({ route: '/tools' })
export default class GenerateTestDataTestDataEstimateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: GenerateTestDataTestDataEstimateUseCase = getInstanceByToken(
      GenerateTestDataTestDataEstimateUseCase,
    ),
  ) {}

  @POST({
    url: '/generate-test-data/estimate',
    options: {
      onRequest: generateTestDataGuards,
      schema: SCHEMAS['POST /tools/generate-test-data/estimate'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof GenerateTestDataEstimateValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const body = request.body

    const result = await this.useCase.execute(
      body,
      AuthenticationMiddleware.actor(request),
    )

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
