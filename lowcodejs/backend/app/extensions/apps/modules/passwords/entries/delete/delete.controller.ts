import { PasswordsEntryDeleteValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, DELETE, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { passwordsGuards } from '#extensions/apps/modules/passwords/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import PasswordsEntryDeleteUseCase from './delete.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Exclui uma senha do canal',
  },
})

@Controller({ route: '/e/apps/passwords' })
export default class PasswordsEntryDeleteController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: PasswordsEntryDeleteUseCase = getInstanceByToken(
      PasswordsEntryDeleteUseCase,
    ),
  ) {}

  @DELETE({
    url: '/channels/:channelId/entries/:entryId',
    options: {
      onRequest: passwordsGuards,
      schema:
        SCHEMAS[
          'DELETE /e/apps/passwords/channels/{channelId}/entries/{entryId}'
        ],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof PasswordsEntryDeleteValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { channelId, entryId } = request.params
    const result = await this.useCase.execute(
      AuthenticationMiddleware.actor(request),
      channelId,
      entryId,
    )
    if (result.isLeft()) return this.http.sendError(response, result.value)
    // The response carries a decrypted secret: neither browser nor proxy keep it.
    response.header('Cache-Control', 'no-store')
    return response.status(200).send(result.value)
  }
}
