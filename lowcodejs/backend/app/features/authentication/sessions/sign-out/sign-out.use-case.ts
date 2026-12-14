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
    /** The inactive accounts whose refresh token passed verification. */
    accounts: ReadonlyArray<StoredAccount>
  }>,
  WithLocale
>

type SignOutResult = {
  /** The account promoted to active, or `null` when none was left. */
  readonly next: {
    readonly account: StoredAccount
    readonly user: User
  } | null
  /** The inactive sessions that stay in the cookie, without the promoted one. */
  readonly sessions: Record<string, string>
}

type Response = Either<HTTPException, SignOutResult>

/**
 * After leaving the active account, which inactive one takes over.
 *
 * The first whose session is still valid: active, outside the trash and in the current
 * generation. Leaving an account promoted the next one in the map without looking at the generation,
 * and a refresh kept before a password change became valid again through the logout
 * door. The same check as `switch-account` and
 * `AuthenticationMiddleware`.
 */
@Service()
export default class AuthenticationSessionSignOutUseCase {
  constructor(
    private readonly session: SessionService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const sessions: Record<string, string> = {}
      let next: SignOutResult['next'] = null

      for (const account of payload.accounts) {
        if (next) {
          sessions[account.accountId] = account.refreshToken
          continue
        }

        const user = await this.session.currentSessionUser(account.payload)
        if (!user) continue

        // Promoting mints a fresh pair from the stored refresh, so it is spent
        // like on `refresh-token`; a spent one is a copy and drops the family.
        const isFirstUse = await this.session.consumeRefreshToken(
          account.payload,
        )
        if (!isFirstUse) {
          await this.session.revokeSessionFamily(account.payload.sub)
          continue
        }

        next = { account, user }
      }

      return right({ next, sessions })
    } catch (error) {
      logger.error(
        { err: error },
        '[authentication/sessions > sign-out][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'AUTHENTICATION_SESSION_SIGN_OUT_ERROR',
        ),
      )
    }
  }
}
