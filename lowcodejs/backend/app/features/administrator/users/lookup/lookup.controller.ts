import { AdministratorUserLookupValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedQuery } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import AdministratorUserLookupUseCase from './lookup.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Busca usuários para os seletores (fórum, menção, campo usuário)',
    description:
      'Lista os membros ativos do ambiente corrente, só com `_id` e `name`, buscando pelo nome. Sem ambiente a lista é vazia. É a rota dos seletores de usuário: a listagem completa (`/users/paginated`) exige MANAGE_USERS.',
  },
})

@Controller({
  route: '/users',
})
export default class AdministratorUserLookupController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorUserLookupUseCase = getInstanceByToken(
      AdministratorUserLookupUseCase,
    ),
  ) {}

  @GET({
    url: '/lookup',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        // Per account: each keystroke after "@" becomes a search, but sweeping the environment
        // by brute force is not picker use.
        RateLimitMiddleware.hook(LIMITER.userLookup),
      ],
      schema: SCHEMAS['GET /users/lookup'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedQuery<typeof AdministratorUserLookupValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const query = request.query

    const result = await this.useCase.execute({
      ...query,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
