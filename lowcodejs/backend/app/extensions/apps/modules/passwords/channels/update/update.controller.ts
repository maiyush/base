import { PasswordsChannelUpdateValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, PUT, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { passwordsGuards } from '#extensions/apps/modules/passwords/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import PasswordsChannelUpdateUseCase from './update.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Atualiza um canal de senhas (apenas o dono)',
  },
})

@Controller({ route: '/e/apps/passwords' })
export default class PasswordsChannelUpdateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: PasswordsChannelUpdateUseCase = getInstanceByToken(
      PasswordsChannelUpdateUseCase,
    ),
  ) {}

  @PUT({
    url: '/channels/:channelId',
    options: {
      onRequest: passwordsGuards,
      schema: SCHEMAS['PUT /e/apps/passwords/channels/{channelId}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<typeof PasswordsChannelUpdateValidator, 'params' | 'body'>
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
    return response.status(200).send(result.value)
  }
}
