import { InstallationImportPlanPreviewValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, POST, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { installationImportGuards } from '#extensions/core/tools/installation-import/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import InstallationImportPlanDryRunUseCase from './dry-run.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Simular a importação sem gravar nada',
    description:
      'Roda o plano contra os primeiros registros da origem e devolve, por campo, o valor original, o valor transformado e o status. Nenhuma escrita acontece, nem no destino, e muito menos na origem. Usa o mesmo resolvedor e o mesmo conversor do apply, para que preview e execução não possam divergir. Plano com problema estrutural volta 200 com `issues` preenchido: é o apply que recusa.',
  },
})

@Controller({ route: '/tools/installation-import' })
export default class InstallationImportPlanDryRunController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: InstallationImportPlanDryRunUseCase = getInstanceByToken(
      InstallationImportPlanDryRunUseCase,
    ),
  ) {}

  @POST({
    url: '/plans/:id/dry-run',
    options: {
      onRequest: installationImportGuards,
      schema: SCHEMAS['POST /tools/installation-import/plans/{id}/dry-run'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof InstallationImportPlanPreviewValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const {
      params: { id },
      body: { limit },
    } = request
    const result = await this.useCase.execute({
      planId: id,
      actor: AuthenticationMiddleware.actor(request),
      limit,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
