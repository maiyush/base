import { left, right, type Either } from '@lowcodejs/shared'
import type {
  User as Entity,
  Merge,
  AuthenticationSessionRefreshTokenPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { User } from '#domain/user/user.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { accountSessionException } from '#features/authentication/sessions/_shared.account-refusal'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import SessionService from '#services/session/session.service'

type Response = Either<HTTPException, Entity>
type Payload = Merge<AuthenticationSessionRefreshTokenPayload, WithLocale>

@Service()
export default class AuthenticationSessionRefreshTokenUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly session: SessionService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const user = await this.users.findActiveView(payload._id)

      if (!user)
        return left(
          HTTPException.NotFound(t('common.user_not_found'), 'USER_NOT_FOUND'),
        )

      // Without this guard a deactivated user renewed the session for 7 days.
      const enabled = User.ensureEnabled(user.status)
      if (enabled.isLeft())
        return left(accountSessionException(t, enabled.value))

      // A refresh issued before the password change is no longer valid; otherwise it
      // would trade for a new access token and the revocation would be useless.
      if (!this.session.isCurrentGeneration(user, payload))
        return left(
          HTTPException.Unauthorized(
            t('user.session_expired'),
            'SESSION_REVOKED',
          ),
        )

      return right(user)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[authentication/sessions > refresh-token][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'AUTHENTICATION_SESSION_REFRESH_TOKEN_ERROR',
        ),
      )
    }
  }
}
