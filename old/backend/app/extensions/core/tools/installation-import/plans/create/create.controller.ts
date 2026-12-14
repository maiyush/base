import { InstallationImportPlanCreateValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, POST, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { installationImportGuards } from '#extensions/core/tools/installation-import/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import InstallationImportPlanCreateUseCase from './create.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Criar um plano de migração com o pareamento já sugerido',
    description:
      'Lê a metadata da origem, compara com as tabelas do ambiente atual e devolve o plano com o auto-match em cascata (slug idêntico, nome normalizado, similaridade) e a confiança de cada sugestão. Par de tipos incompatível nunca vira sugestão de mapeamento: o campo cai para criação ou fica de fora, sempre com o motivo visível. O plano é persistido; a tela pode fechar no meio.',
  },
})

@Controller({ route: '/tools/installation-import' })
export default class InstallationImportPlanCreateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: InstallationImportPlanCreateUseCase = getInstanceByToken(
      InstallationImportPlanCreateUseCase,
    ),
  ) {}

  @POST({
    url: '/plans',
    options: {
      onRequest: installationImportGuards,
      schema: SCHEMAS['POST /tools/installation-import/plans'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof InstallationImportPlanCreateValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const body = request.body

    const result = await this.useCase.execute({
      ...body,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(201).send(result.value)
  }
}
