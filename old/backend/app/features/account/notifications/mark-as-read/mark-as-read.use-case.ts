import { left, right, NOTIFICATION_EVENT } from '@lowcodejs/shared'
import type { Either, Notification } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { notificationNotFoundException } from '#features/account/notifications/_shared.notification-refusal'
import { NotificationPresenter } from '#features/account/notifications/notifications.presenter'
import type { AccountNotificationMarkAsReadPayload } from '#features/account/notifications/notifications.validator'
import { NotificationRepository } from '#repositories/notification/notification.repository'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'
import { NotificationSocketContract } from '#services/notification-socket/notification-socket.contract'

type Response = Either<HTTPException, Notification>

@Service()
export default class AccountNotificationMarkAsReadUseCase {
  constructor(
    private readonly socket: NotificationSocketContract,
    private readonly notifications: NotificationRepository,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: AccountNotificationMarkAsReadPayload,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      // Without `PermissionMiddleware`: the scope is the owner. A notification of another
      // user does not match the filter and falls into the same 404 as the non-existent one.
      const notification = await this.notifications.findActiveOwned(
        payload._id,
        payload.actor.id,
      )

      if (!notification) return left(notificationNotFoundException(t))

      notification.markAsRead(this.date.now())
      await this.notifications.save(notification)

      // Read back as stored, with the `updatedAt` of this write. Gone in the
      // meantime (deleted between the two), it is the same 404.
      const stored = await this.notifications.detail(notification.id)
      if (!stored) return left(notificationNotFoundException(t))

      this.socket.emitToUser(payload.actor.id, NOTIFICATION_EVENT.READ, {
        _id: payload._id,
      })

      return right(NotificationPresenter.show(stored))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[account/notifications > mark-as-read][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ACCOUNT_NOTIFICATION_MARK_AS_READ_ERROR',
        ),
      )
    }
  }
}
