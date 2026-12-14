import { left, right } from '@lowcodejs/shared'
import type { Either, User, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import HTTPException from '#exceptions/http.exception'
import I18nService from '#services/i18n/i18n.service'
import type { StoredAccount } from '#services/session/session.service'
import SessionService from '#services/session/session.service'

type Payload = Merge<
  Readonly<{
    /** The target account, with the refresh token already verified. */
    account: StoredAccount
  }>,
  WithLocale
>

type Response = Either<HTTPException, User>

/**
 * The user of the target account, if its kept session is still valid.
 *
 * The generation stored in the refresh against the user's current one: without it, the refresh
 * that was in the `accountSessions` cookie **before** a password change
 * traded for a new token pair and the revocation was worth nothing -- it was enough
 * to switch accounts and come back. A deactivated or removed account falls into the same 401.
 */
@Service()
export default class AuthenticationSessionSwitchAccountUseCase {
  constructor(
    private readonly session: SessionService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const user = await this.session.currentSessionUser(
        payload.account.payload,
      )

      if (!user) {
        return left(
          HTTPException.Unauthorized(
            t('user.session_expired'),
            'SESSION_REVOKED',
          ),
        )
      }

      // The stored refresh is spent here like any other presentation: one
      // already rotated, or revoked by a sign-out, used to mint a fresh pair
      // through this route, past the reuse detection of `refresh-token`.
      const isFirstUse = await this.session.consumeRefreshToken(
        payload.account.payload,
      )
      if (!isFirstUse) {
        await this.session.revokeSessionFamily(payload.account.payload.sub)
        return left(
          HTTPException.Unauthorized(
            t('user.session_revoked_token_reuse'),
            'SESSION_REVOKED',
          ),
        )
      }

      return right(user)
    } catch (error) {
      logger.error(
        { err: error },
        '[authentication/sessions > switch-account][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'AUTHENTICATION_SESSION_SWITCH_ACCOUNT_ERROR',
        ),
      )
    }
  }
}
