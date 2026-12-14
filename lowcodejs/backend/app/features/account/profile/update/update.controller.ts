import { AccountProfileUpdateValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PUT } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import SessionService from '#services/session/session.service'
import { LIMITER } from '#start/limiter'

import AccountProfileUpdateUseCase from './update.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Atualiza nome, email e preferências; a troca de senha exige a senha atual',
  },
})

@Controller({
  route: 'profile',
})
export default class AccountProfileUpdateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly session: SessionService,
    private readonly useCase: AccountProfileUpdateUseCase = getInstanceByToken(
      AccountProfileUpdateUseCase,
    ),
  ) {}

  @PUT({
    url: '',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        RateLimitMiddleware.hook(LIMITER.accountUpdate),
      ],
      schema: SCHEMAS['PUT /profile'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AccountProfileUpdateValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const body = request.body

    const actor = AuthenticationMiddleware.actor(request)
    const result = await this.useCase.execute({ ...body, actor })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    // E-mail changed without changing the password: the old session fell (sessionVersion
    // went up), so whoever made the change receives tokens with the new claim. On a password
    // change the way out is still signing in again. A changed language also
    // reissues: the `locale` claim is what the session speaks (`i18n.md` §3).
    const claimsChanged =
      result.value.email !== actor.email || result.value.locale !== actor.locale
    if (!body.allowPasswordChange && claimsChanged) {
      const tokens = await this.session.createTokens(result.value, response)
      this.session.setActiveSession(response, result.value._id, tokens)
    }

    return response.status(200).send(result.value)
  }
}
