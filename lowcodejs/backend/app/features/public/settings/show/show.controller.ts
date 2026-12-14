import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { PUBLIC_ROUTE } from '#core/controllers'
import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import HttpResponseService from '#services/http-response/http-response.service'

import PublicSettingShowUseCase from './show.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    // Derived summary would read "Detalhar configuração"; this is only the public subset.
    summary: 'Buscar configurações públicas do sistema',
    description:
      'Retorna apenas o subconjunto de configurações seguro para visitantes não autenticados (branding, logos, flags de setup e IA). Usado pelo SSR do frontend.',
  },
})

@Controller({
  route: '/setting',
})
export default class PublicSettingShowController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: PublicSettingShowUseCase = getInstanceByToken(
      PublicSettingShowUseCase,
    ),
  ) {}

  @GET({
    url: '/public',
    options: {
      config: PUBLIC_ROUTE,
      schema: SCHEMAS['GET /setting/public'],
    },
  })
  async handle(request: FastifyRequest, response: FastifyReply): Promise<void> {
    const result = await this.useCase.execute({ locale: request.locale })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.send(result.value)
  }
}
