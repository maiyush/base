import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET } from 'fastify-decorators'

import { PUBLIC_ROUTE } from '#core/controllers'
import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Verificação de saúde da aplicação',
    description:
      'Liveness: o processo esta de pe e responde. Nao consulta banco nem frontend (_standards/architecture.md §7): probe que depende do vizinho reinicia um app saudavel porque o outro caiu.',
  },
})

@Controller()
export default class HealthCheckController {
  @GET({
    url: '/health-check',
    options: {
      config: PUBLIC_ROUTE,
      schema: SCHEMAS['GET /health-check'],
    },
  })
  async handle(_: FastifyRequest, response: FastifyReply): Promise<void> {
    return response
      .status(200)
      .header('Cache-Control', 'no-store')
      .send({ status: 'ok' })
  }
}
