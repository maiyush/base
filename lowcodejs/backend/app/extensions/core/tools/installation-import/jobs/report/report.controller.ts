import { InstallationImportJobFailuresValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { installationImportGuards } from '#extensions/core/tools/installation-import/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import InstallationImportJobReportUseCase from './report.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Relatório das linhas que falharam',
    description:
      'Uma entrada por falha, com a tabela, o `_id` do registro na origem, o campo e o motivo no idioma da conta de quem rodou a importação. É o que permite corrigir a origem e reimportar: a reimportação atualiza a linha, não duplica.',
  },
})

@Controller({ route: '/tools/installation-import' })
export default class InstallationImportJobReportController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: InstallationImportJobReportUseCase = getInstanceByToken(
      InstallationImportJobReportUseCase,
    ),
  ) {}

  @GET({
    url: '/jobs/:id/report',
    options: {
      onRequest: installationImportGuards,
      schema: SCHEMAS['GET /tools/installation-import/jobs/{id}/report'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof InstallationImportJobFailuresValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { id } = request.params

    const result = await this.useCase.execute(
      id,
      AuthenticationMiddleware.actor(request),
    )

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
