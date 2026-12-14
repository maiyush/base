import { InstallationImportConnectionCreateValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, POST, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { installationImportGuards } from '#extensions/core/tools/installation-import/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import InstallationImportConnectionCreateUseCase from './create.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Testar e salvar uma conexão de origem',
    description:
      'Conecta na instalação de origem em modo somente leitura, detecta o vetor de capacidades dela (workspaces, banco de dados separado, modelo de permissões, relacionamentos, markers de migração) e salva a conexão. Reconectar a mesma origem atualiza o registro existente em vez de duplicá-lo.',
  },
})

@Controller({ route: '/tools/installation-import' })
export default class InstallationImportConnectionCreateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: InstallationImportConnectionCreateUseCase = getInstanceByToken(
      InstallationImportConnectionCreateUseCase,
    ),
  ) {}

  @POST({
    url: '/connections',
    options: {
      onRequest: installationImportGuards,
      schema: SCHEMAS['POST /tools/installation-import/connections'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof InstallationImportConnectionCreateValidator>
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
