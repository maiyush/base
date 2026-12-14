import type { Either } from '@lowcodejs/shared'
import { left, right, NOTIFICATION_EVENT } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { AccountNotificationMarkAllAsReadPayload } from '#features/account/notifications/notifications.validator'
import { NotificationRepository } from '#repositories/notification/notification.repository'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'
import { NotificationSocketContract } from '#services/notification-socket/notification-socket.contract'

type Response = Either<HTTPException, { updated: number }>

@Service()
export default class AccountNotificationMarkAllAsReadUseCase {
  constructor(
    private readonly socket: NotificationSocketContract,
    private readonly notifications: NotificationRepository,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: AccountNotificationMarkAllAsReadPayload,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const updated = await this.notifications.markAllAsRead(
        payload.actor.id,
        this.date.now(),
      )

      this.socket.emitToUser(payload.actor.id, NOTIFICATION_EVENT.READ_ALL, {
        userId: payload.actor.id,
      })

      return right({ updated })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[account/notifications > mark-all-as-read][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ACCOUNT_NOTIFICATION_MARK_ALL_AS_READ_ERROR',
        ),
      )
    }
  }
}
