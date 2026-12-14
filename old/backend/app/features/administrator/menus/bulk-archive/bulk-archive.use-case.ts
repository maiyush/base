import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  AdministratorMenuBulkArchivePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { MenuRepository } from '#repositories/menu/menu.repository'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, { modified: number }>

@Service()
export default class AdministratorMenuBulkArchiveUseCase {
  constructor(
    private readonly menus: MenuRepository,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<Readonly<AdministratorMenuBulkArchivePayload>, WithLocale>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const modified = await this.menus.trashSubtrees(
        payload.ids,
        this.date.now(),
      )

      return right({ modified })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/menus > bulk-archive][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_MENU_BULK_ARCHIVE_ERROR',
        ),
      )
    }
  }
}
