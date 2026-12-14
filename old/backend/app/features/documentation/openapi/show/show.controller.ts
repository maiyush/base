import { ROLE } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import DocumentationOpenapiShowUseCase from './show.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    // Derived summary would read "GET /openapi.json": the route is no CRUD
    // resource, so its tag has no singular to build "Detalhar ..." from.
    summary: 'Documento OpenAPI',
    description:
      'O documento OpenAPI desta instalação, o mesmo que a referência em `/documentation` lê. Restrito a MASTER; para os demais a rota responde 404, para não confirmar que o documento existe.',
  },
})

@Controller()
export default class DocumentationOpenapiShowController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: DocumentationOpenapiShowUseCase = getInstanceByToken(
      DocumentationOpenapiShowUseCase,
    ),
  ) {}

  @GET({
    url: '/openapi.json',
    options: {
      // The docs guard hook answers 404 to anyone but MASTER before this chain
      // runs; the route chain repeats the rule so it holds without the hook.
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        RoleMiddleware.hook([ROLE.MASTER]),
      ],
      schema: SCHEMAS['GET /openapi.json'],
    },
  })
  async handle(
    _request: FastifyRequest,
    response: FastifyReply,
  ): Promise<void> {
    const result = await this.useCase.execute()

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
