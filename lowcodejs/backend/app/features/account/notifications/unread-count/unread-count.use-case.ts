import type { Either } from '@lowcodejs/shared'
import { left, right } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { AccountNotificationUnreadCountPayload } from '#features/account/notifications/notifications.validator'
import { NotificationRepository } from '#repositories/notification/notification.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, { count: number }>

@Service()
export default class AccountNotificationUnreadCountUseCase {
  constructor(
    private readonly notifications: NotificationRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: AccountNotificationUnreadCountPayload,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const count = await this.notifications.countOwned({
        userId: payload.actor.id,
        unreadOnly: true,
      })

      return right({ count })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[account/notifications > unread-count][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ACCOUNT_NOTIFICATION_UNREAD_COUNT_ERROR',
        ),
      )
    }
  }
}
