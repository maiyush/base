import { PasswordsEntryCreateValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, POST, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { passwordsGuards } from '#extensions/apps/modules/passwords/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import PasswordsEntryCreateUseCase from './create.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Cria uma senha no canal (cifrada em repouso)',
  },
})

@Controller({ route: '/e/apps/passwords' })
export default class PasswordsEntryCreateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: PasswordsEntryCreateUseCase = getInstanceByToken(
      PasswordsEntryCreateUseCase,
    ),
  ) {}

  @POST({
    url: '/channels/:channelId/entries',
    options: {
      onRequest: passwordsGuards,
      schema: SCHEMAS['POST /e/apps/passwords/channels/{channelId}/entries'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<typeof PasswordsEntryCreateValidator, 'params' | 'body'>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const {
      params: { channelId },
      body,
    } = request
    const result = await this.useCase.execute(
      AuthenticationMiddleware.actor(request),
      channelId,
      body,
    )
    if (result.isLeft()) return this.http.sendError(response, result.value)
    // The response carries a decrypted secret: neither browser nor proxy keep it.
    response.header('Cache-Control', 'no-store')
    return response.status(201).send(result.value)
  }
}
