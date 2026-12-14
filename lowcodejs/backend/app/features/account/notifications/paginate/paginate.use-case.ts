import { left, right } from '@lowcodejs/shared'
import type { Either, Notification } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ResponseEnvelope } from '#core/response'
import type { Paginated } from '#core/response'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { NotificationPresenter } from '#features/account/notifications/notifications.presenter'
import type { AccountNotificationPaginatePayload } from '#features/account/notifications/notifications.validator'
import { NotificationRepository } from '#repositories/notification/notification.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, Paginated<Notification>>

@Service()
export default class AccountNotificationPaginateUseCase {
  constructor(
    private readonly notifications: NotificationRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: AccountNotificationPaginatePayload,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const owned = {
        userId: payload.actor.id,
        unreadOnly: payload.unreadOnly === true,
      }
      const total = await this.notifications.countOwned(owned)
      const data = await this.notifications.pageOwned({
        ...owned,
        skip: (payload.page - 1) * payload.perPage,
        limit: payload.perPage,
      })

      return right(
        NotificationPresenter.paginated({
          data,
          // Through the helper, and not by hand: the `firstPage` fixed at 1 diverged from it on an
          // empty list, where the right value is 0.
          meta: ResponseEnvelope.buildMeta(total, payload),
        }),
      )
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[account/notifications > paginate][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ACCOUNT_NOTIFICATION_PAGINATE_ERROR',
        ),
      )
    }
  }
}
