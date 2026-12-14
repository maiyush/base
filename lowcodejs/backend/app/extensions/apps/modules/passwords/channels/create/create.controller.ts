import { PasswordsChannelCreateValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, POST, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { passwordsGuards } from '#extensions/apps/modules/passwords/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import PasswordsChannelCreateUseCase from './create.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Cria um canal de senhas (privado por padrão)',
  },
})

@Controller({ route: '/e/apps/passwords' })
export default class PasswordsChannelCreateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: PasswordsChannelCreateUseCase = getInstanceByToken(
      PasswordsChannelCreateUseCase,
    ),
  ) {}

  @POST({
    url: '/channels',
    options: {
      onRequest: passwordsGuards,
      schema: SCHEMAS['POST /e/apps/passwords/channels'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof PasswordsChannelCreateValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const body = request.body
    const result = await this.useCase.execute(
      AuthenticationMiddleware.actor(request),
      body,
    )
    if (result.isLeft()) return this.http.sendError(response, result.value)
    return response.status(201).send(result.value)
  }
}
