import { AdministratorUserLookupShowValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorUserLookupShowUseCase from './lookup-show.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Nome de um usuário do ambiente (seletores)',
    description:
      'Devolve `_id` e `name` de um membro do ambiente corrente, para os seletores mostrarem quem já foi escolhido. Fora do ambiente responde 404.',
  },
})

@Controller({
  route: '/users',
})
export default class AdministratorUserLookupShowController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorUserLookupShowUseCase = getInstanceByToken(
      AdministratorUserLookupShowUseCase,
    ),
  ) {}

  @GET({
    url: '/lookup/:_id',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
      ],
      schema: SCHEMAS['GET /users/lookup/{_id}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof AdministratorUserLookupShowValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params

    const result = await this.useCase.execute({
      ...params,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
