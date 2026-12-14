import { left, right } from '@lowcodejs/shared'
import type { Either, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import HTTPException from '#exceptions/http.exception'
import type { UserResponse } from '#features/_shared.user-response'
import { UserPresenter } from '#features/_shared.user-response'
import I18nService from '#services/i18n/i18n.service'
import type { StoredAccount } from '#services/session/session.service'
import SessionService from '#services/session/session.service'

type Payload = Merge<
  Readonly<{
    /** The account marked as active in the browser, if any. */
    activeId?: string
    /** The accounts whose refresh token passed verification. */
    accounts: ReadonlyArray<StoredAccount>
  }>,
  WithLocale
>

type AccountsResult = {
  readonly activeAccountId: string | null
  readonly accounts: Array<UserResponse>
  /** The inactive sessions that survive the pruning, for the cookie. */
  readonly sessions: Record<string, string>
}

type Response = Either<HTTPException, AccountsResult>

/**
 * The browser's authenticated accounts that are still valid. A deactivated,
 * removed account or one with a revoked session (new generation) leaves the list and the cookie, and
 * the active one only stays active if it survived.
 */
@Service()
export default class AuthenticationSessionAccountsUseCase {
  constructor(
    private readonly session: SessionService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const accounts: Array<UserResponse> = []
      const sessions: Record<string, string> = {}

      for (const account of payload.accounts) {
        const user = await this.session.currentSessionUser(account.payload)
        if (!user) continue

        accounts.push(UserPresenter.response(user))
        if (account.accountId !== payload.activeId) {
          sessions[account.accountId] = account.refreshToken
        }
      }

      let activeAccountId: string | null = null
      const activeIsValid = accounts.some(
        (account) => account._id.toString() === payload.activeId,
      )
      if (payload.activeId && activeIsValid) activeAccountId = payload.activeId

      return right({ activeAccountId, accounts, sessions })
    } catch (error) {
      logger.error(
        { err: error },
        '[authentication/sessions > accounts][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'AUTHENTICATION_SESSION_ACCOUNTS_ERROR',
        ),
      )
    }
  }
}
