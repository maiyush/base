import { left, right, TOKEN_PURPOSE } from '@lowcodejs/shared'
import type { Either, Merge } from '@lowcodejs/shared'
import type { AccountProfileConfirmEmailValidator } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor, z } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  validationTokenNotFoundException,
  validationTokenRedeemException,
  validationTokenUsedException,
} from '#features/_shared.validation-token-refusal'
import { UserRepository } from '#repositories/user/user.repository'
import { ValidationTokenRepository } from '#repositories/validation-token/validation-token.repository'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'
import ValidationTokenService from '#services/validation-token/validation-token.service'

type Response = Either<HTTPException, null>
type Payload = Merge<
  WithActor,
  Readonly<z.infer<typeof AccountProfileConfirmEmailValidator>>
>

/**
 * The link of the new mailbox (`backend.md` §5.7 item 7): the pending e-mail
 * becomes the login, the link is spent once, and every session issued before
 * ends (the claim of the token carries the old address). The code is looked up
 * **for the session's account**, so a link only ever opens its own owner's change.
 */
@Service()
export default class AccountProfileConfirmEmailUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly validationTokens: ValidationTokenRepository,
    private readonly validationToken: ValidationTokenService,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const token = await this.validationTokens.findByCode({
        user: payload.actor.id,
        code: this.validationToken.hashCode(payload.code),
        purpose: TOKEN_PURPOSE.EMAIL_CHANGE,
      })
      if (!token) return left(validationTokenNotFoundException(t))

      const redeemed = token.redeem(this.date.now())
      if (redeemed.isLeft()) {
        if (redeemed.value.code === 'VALIDATION_TOKEN_LAPSED')
          await this.validationTokens.save(token)
        return left(validationTokenRedeemException(t, redeemed.value))
      }

      const user = await this.users.findActiveById(payload.actor.id)
      const pending = user?.pendingEmail
      // No request waiting (the administration set the address meanwhile): the
      // link points at nothing.
      if (!user || !pending) return left(validationTokenNotFoundException(t))

      // Taken since the request: the other account keeps it.
      if (await this.users.emailTaken(pending, user.id))
        return left(
          HTTPException.Conflict(
            t('user.email_already_exists'),
            'USER_ALREADY_EXISTS',
            { email: t('user.email_already_exists') },
          ),
        )

      // Atomic claim: of two concurrent calls with the same link, one wins.
      if (!(await this.validationTokens.claim(token)))
        return left(validationTokenUsedException(t))

      const confirmed = user.confirmEmailChange()
      if (confirmed.isLeft()) return left(validationTokenNotFoundException(t))

      if (!(await this.users.save(user)))
        return left(validationTokenNotFoundException(t))

      return right(null)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[account/profile > confirm-email][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ACCOUNT_PROFILE_CONFIRM_EMAIL_ERROR',
        ),
      )
    }
  }
}
