import {
  AdministratorWorkspaceImportValidator,
  ROLE,
  Json,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import AdministratorWorkspaceImportUseCase from './import.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Importar ambiente',
    description:
      'Cria um ambiente novo a partir de um pacote exportado. É cópia, nunca movimentação: o ambiente de origem continua onde estava.',
  },
})

@Controller()
export default class AdministratorWorkspaceImportController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorWorkspaceImportUseCase = getInstanceByToken(
      AdministratorWorkspaceImportUseCase,
    ),
  ) {}

  // Importing **creates** an environment, so the authority is the same as for creation:
  // instance MASTER. There is no target guard; the environment does not exist yet.
  @POST({
    url: '/workspaces/import',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RateLimitMiddleware.hook(LIMITER.import),
        RoleMiddleware.hook([ROLE.MASTER]),
      ],
      schema: SCHEMAS['POST /workspaces/import'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AdministratorWorkspaceImportValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const payload = request.body

    const result = await this.useCase.execute({
      ...payload,
      // The Zod `loose` body arrives shapeless; here it enters the
      // JSON vocabulary, and whoever checks version and format is `import-table`.
      package: Json.objectFrom(payload.package),
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(201).send(result.value)
  }
}
