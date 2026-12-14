import { randomInt } from 'node:crypto'

import { left, right, type Either, TOKEN_PURPOSE } from '@lowcodejs/shared'
import type {
  AuthenticationSessionRequestCodePayload,
  Merge,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ValidationToken } from '#domain/validation-token/validation-token.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { UserRepository } from '#repositories/user/user.repository'
import { ValidationTokenRepository } from '#repositories/validation-token/validation-token.repository'
import I18nService from '#services/i18n/i18n.service'
import { MailQueueContract } from '#services/mail-queue/mail-queue.contract'
import ValidationTokenService from '#services/validation-token/validation-token.service'

type Response = Either<HTTPException, null>
type Payload = Merge<
  Readonly<AuthenticationSessionRequestCodePayload>,
  WithLocale
>

/**
 * Digits of the recovery code.
 *
 * It was six (~20 bits): ten minutes of window covered the whole space. Eight
 * multiply the sweeping cost by a hundred and still fit in an OTP field
 * someone types — 128 bits of entropy, which the spec asks for "when the channel
 * allows", do not fit a code read from an e-mail and typed by hand. What
 * closes the account is the attempt counter of `validate-code`; this
 * takes the lucky guess out of the way.
 */
export const RECOVERY_CODE_DIGITS = 8

@Service()
export default class AuthenticationSessionRequestCodeUseCase {
  constructor(
    private readonly validationTokens: ValidationTokenRepository,
    private readonly validationToken: ValidationTokenService,
    private readonly emailQueue: MailQueueContract,
    private readonly users: UserRepository,
    private readonly i18n: I18nService,
  ) {}

  /**
   * `randomInt` is a CSPRNG and returns uniformly in the range (it rejects the rest instead of
   * taking the modulo, which would bias the first values). `Math.random()` does not
   * do: the code authenticates the account. Static because it is pure and the entropy
   * spec exercises it without building the use-case.
   */
  generateRecoveryCode(): string {
    const ceiling = 10 ** RECOVERY_CODE_DIGITS

    return randomInt(0, ceiling).toString().padStart(RECOVERY_CODE_DIGITS, '0')
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const user = await this.users.findActiveByEmail(payload.email)

      // An e-mail that does not exist gets the same answer as an e-mail that exists.
      // The 404 from before turned this anonymous route into a registration
      // checker: whoever had a list of e-mails found out, one by one, who
      // has an account here — and the next step is brute-forcing the code, or
      // targeted phishing.
      //
      // No token stored and no e-mail enqueued: whoever asked for nothing
      // receives nothing.
      if (!user) return right(null)

      const code = this.generateRecoveryCode()

      // One valid code at a time: resending retires the previous ones, which
      // stayed accepted and multiplied the chances of whoever guesses (FE-033).
      await this.validationTokens.expireRequested(
        user.id,
        TOKEN_PURPOSE.PASSWORD_RECOVERY,
      )

      await this.validationTokens.create(
        ValidationToken.create({
          id: this.validationTokens.nextId(),
          user: user.id,
          code: this.validationToken.hashCode(code),
          purpose: TOKEN_PURPOSE.PASSWORD_RECOVERY,
        }),
      )

      await this.emailQueue.enqueueAccountEmail({
        template: 'recovery-code',
        data: { name: user.name, code },
        to: [user.email],
        // In the account's language, and not in that of the anonymous request (`i18n.md` §3).
        subject: this.i18n.translator(user.locale)('mail.recovery_subject'),
        locale: user.locale,
      })

      return right(null)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[authentication/sessions > request-code][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'AUTHENTICATION_SESSION_REQUEST_CODE_ERROR',
        ),
      )
    }
  }
}
