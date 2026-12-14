import { left, right } from '@lowcodejs/shared'
import type { Either, Permission as Entity } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { PermissionRepository } from '#repositories/permission/permission.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, Entity[]>

@Service()
export default class AdministratorPermissionListUseCase {
  constructor(
    private readonly permissions: PermissionRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: WithLocale): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      // Without the trash, as in every other read: it was the only one that returned
      // a permission from the trash, and the group form offered it for
      // assignment.
      return right(await this.permissions.listActive())
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/permissions > list][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_PERMISSION_LIST_ERROR',
        ),
      )
    }
  }
}
