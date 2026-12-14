import { PasswordsEntryUpdateValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, PUT, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { passwordsGuards } from '#extensions/apps/modules/passwords/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import PasswordsEntryUpdateUseCase from './update.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Atualiza uma senha do canal',
  },
})

@Controller({ route: '/e/apps/passwords' })
export default class PasswordsEntryUpdateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: PasswordsEntryUpdateUseCase = getInstanceByToken(
      PasswordsEntryUpdateUseCase,
    ),
  ) {}

  @PUT({
    url: '/channels/:channelId/entries/:entryId',
    options: {
      onRequest: passwordsGuards,
      schema:
        SCHEMAS['PUT /e/apps/passwords/channels/{channelId}/entries/{entryId}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<typeof PasswordsEntryUpdateValidator, 'params' | 'body'>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const {
      params: { channelId, entryId },
      body,
    } = request
    const result = await this.useCase.execute(
      AuthenticationMiddleware.actor(request),
      channelId,
      entryId,
      body,
    )
    if (result.isLeft()) return this.http.sendError(response, result.value)
    // The response carries a decrypted secret: neither browser nor proxy keep it.
    response.header('Cache-Control', 'no-store')
    return response.status(200).send(result.value)
  }
}
