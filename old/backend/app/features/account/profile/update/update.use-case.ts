import { randomBytes } from 'node:crypto'

import type { Either } from '@lowcodejs/shared'
import { left, right, TOKEN_PURPOSE } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import { User } from '#domain/user/user.entity'
import { ValidationToken } from '#domain/validation-token/validation-token.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  UserPresenter,
  type UserResponse,
} from '#features/_shared.user-response'
import type { AccountProfileUpdatePayload } from '#features/account/profile/profile.validator'
import { UserRepository } from '#repositories/user/user.repository'
import { UserMetadataGroupRepository } from '#repositories/user-metadata-group/user-metadata-group.repository'
import { ValidationTokenRepository } from '#repositories/validation-token/validation-token.repository'
import I18nService from '#services/i18n/i18n.service'
import { MailQueueContract } from '#services/mail-queue/mail-queue.contract'
import { PasswordContract } from '#services/password/password.contract'
import UserMetadataValidatorService from '#services/user-metadata-validator/user-metadata-validator.service'
import ValidationTokenService from '#services/validation-token/validation-token.service'
import { Env } from '#start/env'

type Response = Either<HTTPException, UserResponse>
type Payload = Readonly<AccountProfileUpdatePayload>

@Service()
export default class AccountProfileUpdateUseCase {
  constructor(
    private readonly passwordService: PasswordContract,
    private readonly users: UserRepository,
    private readonly metadataGroups: UserMetadataGroupRepository,
    private readonly metadata: UserMetadataValidatorService,
    private readonly validationTokens: ValidationTokenRepository,
    private readonly validationToken: ValidationTokenService,
    private readonly emailQueue: MailQueueContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      // The entity carries the hash: the password change checks the current
      // one before writing the new.
      const user = await this.users.findActiveById(payload.actor.id)

      if (!user) return left(this.userNotFound(t))

      // Changing the own e-mail to that of another account was accepted: it was enough to
      // store the MASTER's e-mail here for their recovery code to start
      // matching two documents. The model's unique index closes that in the
      // database; this guard is what returns 409 instead of a duplicate key
      // 500.
      const taken = await this.users.emailTaken(payload.email, user.id)

      if (taken)
        return left(
          HTTPException.Conflict(
            t('user.email_already_exists'),
            'USER_ALREADY_EXISTS',
            { email: t('user.email_already_exists') },
          ),
        )

      // Changing the e-mail is taking over the account: the next recovery code goes
      // to the new mailbox, and the original owner loses the way back. Only the
      // password change branch checked the current password (just below); here
      // the e-mail was stored with nothing beyond the session cookie — a browser
      // left open was enough.
      const emailChanged = user.changesEmail(payload.email)

      if (
        emailChanged &&
        !payload.allowPasswordChange &&
        !payload.currentPassword
      )
        return left(
          HTTPException.UnprocessableEntity(
            t('user.current_password_required_for_email'),
            'VALIDATION_ERROR',
            {
              currentPassword: t('user.field_error_current_password_required'),
            },
          ),
        )

      // The current password is checked once, for the e-mail change and for the password
      // change.
      if (emailChanged || payload.allowPasswordChange) {
        const confirmed = await this.passwordService.compare(
          payload.currentPassword ?? '',
          user.password,
        )

        if (!confirmed)
          return left(
            HTTPException.Unauthorized(
              t('user.current_password_incorrect'),
              'INVALID_CREDENTIALS',
              { currentPassword: t('user.current_password_incorrect') },
            ),
          )
      }

      // The owner writes only the fields marked `selfEdit`; the others keep the
      // stored value, whatever the body says.
      if (payload.metadata) {
        const metadata = await this.metadata.validate({
          groups: await this.metadataGroups.listActiveView(),
          payload: payload.metadata,
          current: user.snapshot().metadata,
          mode: 'update',
          selfEdit: true,
          locale: payload.actor.locale,
        })
        if (metadata.isLeft())
          return left(
            HTTPException.UnprocessableEntity(
              t('common.invalid_request'),
              'VALIDATION_ERROR',
              metadata.value,
            ),
          )
        user.changeMetadata(metadata.value)
      }

      // A new e-mail only waits: it becomes the login after the link sent to the
      // new address is used (`backend.md` §5.7 item 7). Until then the account
      // keeps the current address and its open sessions.
      if (emailChanged) user.requestEmailChange(payload.email)

      const profile = {
        name: payload.name,
        email: user.email,
        notificationsEnabled: payload.notificationsEnabled,
        locale: payload.locale,
      }

      if (!payload.allowPasswordChange) {
        user.editProfile(profile)
        // Removed between the read above and this write: same answer as when
        // the read itself misses it.
        if (!(await this.users.save(user))) return left(this.userNotFound(t))
        if (emailChanged) await this.askConfirmation(user)

        return await this.answer(t, user.id)
      }

      // Second barrier of the validator's `requiredWhen`: without it, the `?? ''`
      // stored the hash of an empty string and locked the account with 200.
      if (!payload.newPassword)
        return left(
          HTTPException.UnprocessableEntity(
            t('user.new_password_required'),
            'VALIDATION_ERROR',
            { newPassword: t('user.new_password_required') },
          ),
        )

      // Changing the credential brings down the sessions opened with the old one, including
      // that of whoever made the change, who needs to sign in again.
      user.editProfile({
        ...profile,
        password: await this.passwordService.hash(payload.newPassword),
      })
      // Read just above: gone now is a defect (500), not a 404.
      if (!(await this.users.save(user)))
        return left(this.failure(t, 'account gone before the write'))
      if (emailChanged) await this.askConfirmation(user)

      return await this.answer(t, user.id)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[account/profile > update][error]')
      return left(this.failure(t))
    }
  }

  /**
   * The link for the new mailbox, and the notice for the old one. One live link
   * at a time: asking again retires the previous. The link is built from
   * `APP_CLIENT_URL`, never from the request headers (`backend.md` §5.7 item 5).
   */
  private async askConfirmation(user: User): Promise<void> {
    const pending = user.pendingEmail
    if (!pending) return

    const code = randomBytes(32).toString('base64url')
    await this.validationTokens.expireRequested(
      user.id,
      TOKEN_PURPOSE.EMAIL_CHANGE,
    )
    await this.validationTokens.create(
      ValidationToken.create({
        id: this.validationTokens.nextId(),
        user: user.id,
        code: this.validationToken.hashCode(code),
        purpose: TOKEN_PURPOSE.EMAIL_CHANGE,
      }),
    )

    const t = this.i18n.translator(user.locale)
    await this.emailQueue.enqueueAccountEmail({
      template: 'email-change',
      data: {
        name: user.name,
        recipientType: 'new',
        confirmUrl: `${Env.APP_CLIENT_URL}/profile?confirm-email=${code}`,
      },
      to: [pending],
      subject: t('mail.email_change_subject_new'),
      locale: user.locale,
    })
    await this.emailQueue.enqueueAccountEmail({
      template: 'email-change',
      data: { name: user.name, recipientType: 'old' },
      to: [user.email],
      subject: t('mail.email_change_subject_old'),
      locale: user.locale,
    })
  }

  private userNotFound(t: Translate): HTTPException {
    return HTTPException.NotFound(t('common.user_not_found'), 'USER_NOT_FOUND')
  }

  /** The account as written, in the response shape. */
  private async answer(t: Translate, id: string): Promise<Response> {
    const written = await this.users.detail(id)
    if (!written) return left(this.failure(t, 'account gone after the write'))
    const [shown] = await this.metadata.expose([written])
    if (!shown) return left(this.failure(t, 'account gone after the write'))
    return right(UserPresenter.response(shown))
  }

  /**
   * The answer of a defect: the record read or written just before is gone.
   * The same 500 the `catch` gives, logged under the same tag.
   */
  private failure(t: Translate, cause?: string): HTTPException {
    if (cause) logger.error({ cause }, '[account/profile > update][error]')
    return HTTPException.InternalServerError(
      t('common.server_error'),
      'ACCOUNT_PROFILE_UPDATE_ERROR',
    )
  }
}
