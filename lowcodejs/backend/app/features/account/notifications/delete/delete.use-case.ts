import type { Either } from '@lowcodejs/shared'
import { left, right } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { notificationNotFoundException } from '#features/account/notifications/_shared.notification-refusal'
import type { AccountNotificationDeletePayload } from '#features/account/notifications/notifications.validator'
import { NotificationRepository } from '#repositories/notification/notification.repository'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, { ok: true }>

@Service()
export default class AccountNotificationDeleteUseCase {
  constructor(
    private readonly notifications: NotificationRepository,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: AccountNotificationDeletePayload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      // Scoped to the owner: another user's notification is the same 404 as
      // a missing one.
      const notification = await this.notifications.findActiveOwned(
        payload._id,
        payload.actor.id,
      )

      if (!notification) return left(notificationNotFoundException(t))

      notification.sendToTrash(this.date.now())
      await this.notifications.save(notification)

      return right({ ok: true })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[account/notifications > delete][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ACCOUNT_NOTIFICATION_DELETE_ERROR',
        ),
      )
    }
  }
}
