import { left, right, type Either, TOKEN_PURPOSE } from '@lowcodejs/shared'
import type {
  AuthenticationSessionValidateCodeValidator,
  User as UserRecord,
  Merge,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale, z } from '#core/validator'
import { User } from '#domain/user/user.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  validationTokenAttemptsException,
  validationTokenNotFoundException,
  validationTokenRedeemException,
  validationTokenUsedException,
} from '#features/_shared.validation-token-refusal'
import { accountSessionException } from '#features/authentication/sessions/_shared.account-refusal'
import { UserRepository } from '#repositories/user/user.repository'
import { ValidationTokenRepository } from '#repositories/validation-token/validation-token.repository'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'
import {
  RateLimitContract,
  type RateLimitRule,
} from '#services/rate-limit/rate-limit.contract'
import ValidationTokenService from '#services/validation-token/validation-token.service'

type Response = Either<HTTPException, { user: UserRecord }>
type Payload = Merge<
  Readonly<z.infer<typeof AuthenticationSessionValidateCodeValidator>>,
  WithLocale
>

/**
 * Wrong guesses per **account**, and not per request.
 *
 * The count lives in Redis and does not belong to the token document: asking for a
 * new code issues another document, and a counter stored in the token would reset
 * along — which is exactly the way out the attacker would take. The window covers the
 * code's (10 min) and the block lasts 20.
 */
const RECOVERY_ATTEMPTS: Readonly<RateLimitRule> = {
  name: 'recovery-code-attempt',
  requests: 5,
  durationSeconds: 10 * 60,
  blockSeconds: 20 * 60,
}

@Service()
export default class AuthenticationSessionValidateCodeUseCase {
  constructor(
    private readonly validationTokens: ValidationTokenRepository,
    private readonly validationToken: ValidationTokenService,
    private readonly attempts: RateLimitContract,
    private readonly users: UserRepository,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      // The owner **before** the code. While the query was a global `{ code, purpose }`
      // and the e-mail was only compared after the match, any live code
      // in the system matched first: it was enough to guess six digits until
      // hitting **someone's**, and the following `!==` had already lost the chance to
      // separate the accounts. Now the database filter is the scope.
      const accountId = await this.users.findActiveIdByEmail(payload.email)

      // The same "not found" answer for a non-existent e-mail, an account in the
      // trash and a wrong code: none of the three confirms anything about someone
      // else's account.
      const notFound = validationTokenNotFoundException(t)
      const tooManyAttempts = validationTokenAttemptsException(t)

      if (!accountId) return left(notFound)

      // The quota is checked before the match: exceeded, the current code has already
      // died and not even a hit counts anymore.
      if (!(await this.attempts.peek(RECOVERY_ATTEMPTS, accountId)).allowed) {
        await this.validationTokens.expireRequested(
          accountId,
          TOKEN_PURPOSE.PASSWORD_RECOVERY,
        )
        return left(tooManyAttempts)
      }

      const token = await this.validationTokens.findByCode({
        user: accountId,
        code: this.validationToken.hashCode(payload.code),
        purpose: TOKEN_PURPOSE.PASSWORD_RECOVERY,
      })

      if (!token) {
        const verdict = await this.attempts.consume(
          RECOVERY_ATTEMPTS,
          accountId,
        )

        // It just blew: invalidates the current code. Without this the attacker
        // would wait for the block to pass and continue from where they stopped, with the same
        // live code on the other side.
        if (!verdict.allowed) {
          await this.validationTokens.expireRequested(
            accountId,
            TOKEN_PURPOSE.PASSWORD_RECOVERY,
          )
          return left(tooManyAttempts)
        }

        return left(notFound)
      }

      // Single use, deadline and status: the code rules belong to the entity. The
      // code that expires now stays stored as expired.
      const redeemed = token.redeem(this.date.now())

      if (redeemed.isLeft()) {
        if (redeemed.value.code === 'VALIDATION_TOKEN_LAPSED')
          await this.validationTokens.save(token)
        return left(validationTokenRedeemException(t, redeemed.value))
      }

      // The fresh read of the account, and not the populated `token.user` — that is a
      // snapshot of the moment the code was requested, and whoever went to the trash
      // afterwards would get a session through it.
      const user = await this.users.findActiveView(accountId)
      if (!user) return left(notFound)

      // Recovery issues a session: the same guard as sign-in and
      // refresh, otherwise the inactive account got in through here. Before marking the
      // code: the 401 cannot burn the code nor reset the quota.
      const enabled = User.ensureEnabled(user.status)
      if (enabled.isLeft())
        return left(accountSessionException(t, enabled.value))

      // Atomic claim: of the simultaneous calls with the same code, only one
      // goes from REQUESTED to VALIDATED; reading the status above and marking later
      // let both issue a session.
      if (!(await this.validationTokens.claim(token)))
        return left(validationTokenUsedException(t))

      // Got it right: the account comes back with the whole quota for the next recovery.
      await this.attempts.reset(RECOVERY_ATTEMPTS, accountId)

      return right({ user })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[authentication/sessions > validate-code][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'AUTHENTICATION_SESSION_VALIDATE_CODE_ERROR',
        ),
      )
    }
  }
}
