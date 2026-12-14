import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  AdministratorMenuUnarchivePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  menuNotFoundException,
  menuRestoreException,
} from '#features/administrator/menus/_shared.menu-refusal'
import { MenuRepository } from '#repositories/menu/menu.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, null>
type Payload = Merge<Readonly<AdministratorMenuUnarchivePayload>, WithLocale>

@Service()
export default class AdministratorMenuUnarchiveUseCase {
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

      // The slug is unique among live items by application rule: the index
      // `{ workspace, slug, trashed }` is not `unique`, so the database does
      // not refuse the duplicate. Trash an item, create another with the same
      // name, restore the first: two live items on one URL.
      let parentTrashed = false
      if (menu.parent)
        parentTrashed = !(await this.menus.findActiveById(menu.parent))
      const restored = menu.restoreFromTrash({
        slugTaken: await this.menus.slugTaken(menu.slug),
        parentTrashed,
      })
      if (restored.isLeft())
        return left(menuRestoreException(t, restored.value))

      await this.menus.restore([menu.id])

      return right(null)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/menus > unarchive][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_MENU_UNARCHIVE_ERROR',
        ),
      )
    }
  }
}
