import { left, right, type Either, TOKEN_PURPOSE } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import { ValidationToken } from '#domain/validation-token/validation-token.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { AuthenticationSessionResetPasswordPayload } from '#features/authentication/sessions/sessions.validator'
import { UserRepository } from '#repositories/user/user.repository'
import { ValidationTokenRepository } from '#repositories/validation-token/validation-token.repository'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'
import { MailQueueContract } from '#services/mail-queue/mail-queue.contract'
import { PasswordContract } from '#services/password/password.contract'

type Response = Either<HTTPException, null>
type Payload = Readonly<AuthenticationSessionResetPasswordPayload>

@Service()
export default class AuthenticationSessionResetPasswordUseCase {
  constructor(
    private readonly date: DateContract,
    private readonly emailQueue: MailQueueContract,
    private readonly password: PasswordContract,
    private readonly users: UserRepository,
    private readonly validationTokens: ValidationTokenRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const user = await this.users.findActiveById(payload.actor.id)

      if (!user)
        return left(
          HTTPException.NotFound(t('common.user_not_found'), 'USER_NOT_FOUND'),
        )

      // The validated code is consumed here, and not on validation: it is this route
      // that spends the right it bought. While the use-case did not look
      // at it, the session was valid for the 24h of the access token to change the password
      // as many times as it wanted, long after the ten-minute code had
      // died.
      //
      // The whole claim in one step (the repository), so two
      // simultaneous requests do not spend the same code. The window is the
      // same the code has to be validated, and not the session's.
      const claimed = await this.validationTokens.spendValidated({
        user: user.id,
        purpose: TOKEN_PURPOSE.PASSWORD_RECOVERY,
        validatedSince: ValidationToken.validatedSince(this.date.now()),
      })

      if (!claimed)
        return left(
          HTTPException.Forbidden(
            t('user.recovery_code_not_validated'),
            'RECOVERY_CODE_NOT_VALIDATED',
          ),
        )

      // Changing the credential brings down the sessions already opened with the old one.
      user.changePassword(await this.password.hash(payload.password))
      // Read just above: gone now is a defect (500), not a 404.
      if (!(await this.users.save(user)))
        return left(this.failure(t, 'account gone before the write'))

      await this.emailQueue.enqueueAccountEmail({
        template: 'reset-password-confirmation',
        data: { name: user.name },
        to: [user.email],
        subject: this.i18n.translator(user.locale)('mail.reset_subject'),
        locale: user.locale,
      })

      return right(null)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[authentication/sessions > reset-password][error]',
      )
      return left(this.failure(t))
    }
  }

  /**
   * The answer of a defect: the record read or written just before is gone.
   * The same 500 the `catch` gives, logged under the same tag.
   */
  private failure(t: Translate, cause?: string): HTTPException {
    if (cause)
      logger.error(
        { cause },
        '[authentication/sessions > reset-password][error]',
      )
    return HTTPException.InternalServerError(
      t('common.server_error'),
      'AUTHENTICATION_SESSION_RESET_PASSWORD_ERROR',
    )
  }
}
