import { WorkspaceFileCreateValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import WorkspaceFileCreateUseCase from './create.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    // Derived summary would read "Criar arquivo"; the route starts an upload.
    summary: 'Iniciar upload de arquivo',
    description:
      'Recebe apenas os metadados do arquivo, nunca os bytes. Registra o arquivo como PENDING, abre o upload no destino e devolve as URLs pré-assinadas que o cliente usa para enviar cada parte direto ao armazenamento.',
  },
})

@Controller({
  route: '/files',
})
export default class WorkspaceFileCreateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceFileCreateUseCase = getInstanceByToken(
      WorkspaceFileCreateUseCase,
    ),
  ) {}

  @POST({
    url: '',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RateLimitMiddleware.hook(LIMITER.upload),
      ],
      schema: SCHEMAS['POST /files'],
    },
  })
  async handle(
    request: FastifyRequest<ValidatedBody<typeof WorkspaceFileCreateValidator>>,
    response: FastifyReply,
  ): Promise<void> {
    const payload = request.body

    // The owner comes from the JWT, never from the body: whoever calls the API directly would pass
    // any id if the field were accepted on input.
    const result = await this.useCase.execute({
      ...payload,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(201).send(result.value)
  }
}
