import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  AdministratorMenuArchivePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  menuNotFoundException,
  menuTrashException,
} from '#features/administrator/menus/_shared.menu-refusal'
import { MenuRepository } from '#repositories/menu/menu.repository'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, null>
type Payload = Merge<Readonly<AdministratorMenuArchivePayload>, WithLocale>

@Service()
export default class AdministratorMenuArchiveUseCase {
  constructor(
    private readonly menus: MenuRepository,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      // The trashed one too: an item already in the trash is a 409 of state,
      // not the 404 of one that does not exist (`backend.md` §7).
      const menu =
        (await this.menus.findActiveById(payload._id)) ??
        (await this.menus.findTrashedById(payload._id))
      if (!menu) return left(menuNotFoundException(t))

      const trashed = menu.sendToTrash(this.date.now())
      if (trashed.isLeft()) return left(menuTrashException(t, trashed.value))

      // Cascade, not 409: the bulk route already cascaded, and two opposite
      // policies let `bulk-trash` with one id pass where this one refused.
      await this.menus.trashSubtrees([menu.id], this.date.now())

      return right(null)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/menus > archive][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_MENU_ARCHIVE_ERROR',
        ),
      )
    }
  }
}
