import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import SessionService from '#services/session/session.service'

import AuthenticationSessionAccountsUseCase from './accounts.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Listar contas autenticadas',
    description:
      'Lista as contas autenticadas neste navegador usando os cookies httpOnly de refresh token.',
  },
})

@Controller({
  route: 'authentication',
})
export default class AuthenticationSessionAccountsController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly session: SessionService,
    private readonly useCase: AuthenticationSessionAccountsUseCase = getInstanceByToken(
      AuthenticationSessionAccountsUseCase,
    ),
  ) {}

  @GET({
    url: '/accounts',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
      ],
      schema: SCHEMAS['GET /authentication/accounts'],
    },
  })
  async handle(request: FastifyRequest, response: FastifyReply): Promise<void> {
    const result = await this.useCase.execute({
      activeId: this.session.getActiveAccountId(request),
      accounts: await this.session.verifyAccountSessions(
        request,
        this.session.readAllAccountSessions(request),
      ),
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    const { activeAccountId, accounts, sessions } = result.value

    // Prunes the invalid inactive sessions and confirms (or ends) the active one.
    this.session.syncAccounts({ response, sessions, activeAccountId })

    return response.status(200).send({
      activeAccountId,
      accounts,
    })
  }
}
