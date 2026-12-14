import { InstallationImportPlanUpdateValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, PATCH, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { installationImportGuards } from '#extensions/core/tools/installation-import/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import InstallationImportPlanUpdateUseCase from './update.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Salvar o pareamento ajustado na tela de mapeamento',
    description:
      'O plano é um documento, não estado de tela: sem esta rota o ajuste do usuário não sobreviveria a um recarregamento, e o dry-run continuaria olhando para a sugestão automática em vez de para a decisão dele. As sugestões do auto-match são preservadas: elas registram de onde cada linha veio.',
  },
})

@Controller({ route: '/tools/installation-import' })
export default class InstallationImportPlanUpdateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: InstallationImportPlanUpdateUseCase = getInstanceByToken(
      InstallationImportPlanUpdateUseCase,
    ),
  ) {}

  @PATCH({
    url: '/plans/:id',
    options: {
      onRequest: installationImportGuards,
      schema: SCHEMAS['PATCH /tools/installation-import/plans/{id}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof InstallationImportPlanUpdateValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const {
      params: { id },
      body,
    } = request
    const result = await this.useCase.execute({
      id,
      body,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
