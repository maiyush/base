import type { Either } from '@lowcodejs/shared'
import { left, right } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { MenuRepository } from '#repositories/menu/menu.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, { deleted: number }>

@Service()
export default class AdministratorMenuPurgeUseCase {
  constructor(
    private readonly menus: MenuRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: WithLocale): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      // An item with an **active** child is not deleted for good, or the
      // child points to a parent that no longer exists.
      const eligible: string[] = []
      for (const menu of await this.menus.listTrashed()) {
        const deletable = menu.ensureDeletable({
          hasActiveChildren: await this.menus.hasActiveChildren(menu.id),
        })
        if (deletable.isRight()) eligible.push(menu.id)
      }

      const deleted = await this.menus.delete(eligible)

      return right({ deleted })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/menus > purge][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_MENU_PURGE_ERROR',
        ),
      )
    }
  }
}
