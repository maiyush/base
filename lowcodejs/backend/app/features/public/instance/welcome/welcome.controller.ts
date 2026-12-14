import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET } from 'fastify-decorators'

import { PUBLIC_ROUTE } from '#core/controllers'
import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Página inicial com redirecionamento para a documentação',
    description: 'Redireciona para a documentação da API',
  },
})

/**
 * Action without use-case, on purpose: it only redirects to the docs page.
 * There is no data to read and no rule to apply, so a use-case would be an
 * empty class that forwards nothing; the redirect is HTTP and stays here.
 */
@Controller()
export default class PublicInstanceWelcomeController {
  @GET({
    url: '',
    options: {
      config: PUBLIC_ROUTE,
      schema: SCHEMAS['GET /'],
    },
  })
  async handle(
    _: FastifyRequest,
    response: FastifyReply,
  ): Promise<FastifyReply> {
    return response.status(302).redirect('/documentation')
  }
}
