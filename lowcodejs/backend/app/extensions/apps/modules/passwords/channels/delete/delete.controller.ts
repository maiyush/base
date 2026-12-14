import { PasswordsChannelDeleteValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, DELETE, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { passwordsGuards } from '#extensions/apps/modules/passwords/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import PasswordsChannelDeleteUseCase from './delete.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Exclui um canal e todas as suas senhas (apenas o dono)',
  },
})

@Controller({ route: '/e/apps/passwords' })
export default class PasswordsChannelDeleteController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: PasswordsChannelDeleteUseCase = getInstanceByToken(
      PasswordsChannelDeleteUseCase,
    ),
  ) {}

  @DELETE({
    url: '/channels/:channelId',
    options: {
      onRequest: passwordsGuards,
      schema: SCHEMAS['DELETE /e/apps/passwords/channels/{channelId}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof PasswordsChannelDeleteValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { channelId } = request.params
    const result = await this.useCase.execute(
      AuthenticationMiddleware.actor(request),
      channelId,
    )
    if (result.isLeft()) return this.http.sendError(response, result.value)
    return response.status(200).send(result.value)
  }
}
