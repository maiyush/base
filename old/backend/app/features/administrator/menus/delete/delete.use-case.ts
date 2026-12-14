import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  AdministratorMenuDeletePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  menuDeleteException,
  menuNotFoundException,
} from '#features/administrator/menus/_shared.menu-refusal'
import { MenuRepository } from '#repositories/menu/menu.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, null>
type Payload = Merge<Readonly<AdministratorMenuDeletePayload>, WithLocale>

@Service()
export default class AdministratorMenuDeleteUseCase {
  constructor(
    private readonly menus: MenuRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      // The live one too: an item out of the trash is a 409 of state, not
      // the 404 of one that does not exist (`backend.md` §7).
      const menu =
        (await this.menus.findTrashedById(payload._id)) ??
        (await this.menus.findActiveById(payload._id))
      if (!menu) return left(menuNotFoundException(t))

      // The same guard as bulk-delete and empty-trash: deleting an item with an
      // **active** child leaves the child under a parent that does not exist
      // (remove-from-trash restores one item alone, so an active child under
      // a trashed parent is reachable).
      const deletable = menu.ensureDeletable({
        hasActiveChildren: await this.menus.hasActiveChildren(menu.id),
      })
      if (deletable.isLeft())
        return left(menuDeleteException(t, deletable.value))

      await this.menus.delete([menu.id])

      return right(null)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/menus > delete][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_MENU_DELETE_ERROR',
        ),
      )
    }
  }
}
