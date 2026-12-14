import { PasswordsEntryListValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { passwordsGuards } from '#extensions/apps/modules/passwords/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import PasswordsEntryListUseCase from './list.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Lista as senhas de um canal, sem o segredo',
  },
})

@Controller({ route: '/e/apps/passwords' })
export default class PasswordsEntryListController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: PasswordsEntryListUseCase = getInstanceByToken(
      PasswordsEntryListUseCase,
    ),
  ) {}

  @GET({
    url: '/channels/:channelId/entries',
    options: {
      onRequest: passwordsGuards,
      schema: SCHEMAS['GET /e/apps/passwords/channels/{channelId}/entries'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof PasswordsEntryListValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { channelId } = request.params
    const result = await this.useCase.execute(
      AuthenticationMiddleware.actor(request),
      channelId,
    )
    if (result.isLeft()) return this.http.sendError(response, result.value)
    // The response carries a decrypted secret: neither browser nor proxy keep it.
    response.header('Cache-Control', 'no-store')
    return response.status(200).send(result.value)
  }
}
