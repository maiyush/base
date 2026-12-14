import { left, right, type Either } from '@lowcodejs/shared'
import type {
  AuthenticationSessionSignInValidator,
  User as Entity,
  Merge,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { WithLocale, z } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { accountSessionException } from '#features/authentication/sessions/_shared.account-refusal'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import { PasswordContract } from '#services/password/password.contract'

type Response = Either<HTTPException, Entity>
type Payload = Merge<
  Readonly<z.infer<typeof AuthenticationSessionSignInValidator>>,
  WithLocale
>

/**
 * A bcrypt hash (cost 12, the same as `PasswordService`) of a secret
 * nobody knows. The non-existent account pays the same `compare` as the existing one.
 */
const MISSING_ACCOUNT_HASH =
  '$2b$12$B1god3CxDxXzV6Q8hrBzpOAgu53c17e9WFnt.a/anUIt4IwkXWOM6'

@Service()
export default class AuthenticationSessionSignInUseCase {
  constructor(
    private readonly passwordService: PasswordContract,
    private readonly users: UserRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      // The entity carries the hash: `password` is `hidden` in
      // `models/user.ts`, which is what keeps the route from returning it.
      const account = await this.users.findActiveByEmail(payload.email)
      // The password is checked **before** any other answer, and against a
      // fake hash when the account does not exist. Before, "Usuario inativo"
      // came out with any password -- confirming that the e-mail exists and is
      // deactivated -- and the non-existent e-mail answered without bcrypt, fast
      // enough to enumerate accounts by timing.
      let hash = MISSING_ACCOUNT_HASH
      if (account?.password) hash = account.password
      const passwordDoesMatch = await this.passwordService.compare(
        payload.password,
        hash,
      )

      if (!account || !passwordDoesMatch)
        return left(this.invalidCredentials(t))

      const opened = account.openSession()
      if (opened.isLeft()) return left(accountSessionException(t, opened.value))

      // The response shape (groups loaded, no hash) for the session.
      const user = await this.users.findActiveView(account.id)
      if (!user) return left(this.invalidCredentials(t))

      return right(user)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[authentication/sessions > sign-in][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'AUTHENTICATION_SESSION_SIGN_IN_ERROR',
        ),
      )
    }
  }

  private invalidCredentials(t: Translate): HTTPException {
    return HTTPException.Unauthorized(
      t('user.invalid_credentials'),
      'INVALID_CREDENTIALS',
      {
        email: t('user.invalid_credentials'),
        password: t('user.invalid_credentials'),
      },
    )
  }
}
