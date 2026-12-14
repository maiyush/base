import { EXTENSION_TYPE, ROLE } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { ExtensionActiveMiddleware } from '#middleware/extension-active.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import DashboardStatsShowUseCase from './show.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Estatísticas agregadas para o módulo Dashboard',
    description:
      'Retorna contagens, séries temporais e atividades recentes do sistema. Blindado por ExtensionActiveMiddleware (apps/modules/dashboard).',
  },
})

@Controller({
  route: '/e/apps/dashboard',
})
export default class DashboardStatsShowController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: DashboardStatsShowUseCase = getInstanceByToken(
      DashboardStatsShowUseCase,
    ),
  ) {}

  @GET({
    url: '/stats',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RoleMiddleware.hook([ROLE.MASTER, ROLE.ADMINISTRATOR]),
        ExtensionActiveMiddleware.hook({
          pkg: 'apps',
          type: EXTENSION_TYPE.MODULE,
          extensionId: 'dashboard',
        }),
      ],
      schema: SCHEMAS['GET /e/apps/dashboard/stats'],
    },
  })
  async handle(request: FastifyRequest, response: FastifyReply): Promise<void> {
    const result = await this.useCase.execute({ locale: request.locale })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
