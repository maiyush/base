import { AREA_CAPABILITY } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorTemplateListUseCase from './list.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Catálogo de templates lido da pasta TEMPLATES_DIR no boot: id, nome, versão, autor, miniatura, o que cada um permite ajustar e as fontes aceitas. Exige a capacidade MANAGE_SETTINGS.',
  },
})

@Controller({
  route: '/templates',
})
export default class AdministratorTemplateListController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorTemplateListUseCase = getInstanceByToken(
      AdministratorTemplateListUseCase,
    ),
  ) {}

  @GET({
    url: '',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_SETTINGS),
      ],
      schema: SCHEMAS['GET /templates'],
    },
  })
  async handle(request: FastifyRequest, response: FastifyReply): Promise<void> {
    const result = await this.useCase.execute({
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
