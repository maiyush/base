import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  AdministratorMenuBulkUnarchivePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { MenuRepository } from '#repositories/menu/menu.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, { modified: number }>

@Service()
export default class AdministratorMenuBulkUnarchiveUseCase {
  constructor(
    private readonly menus: MenuRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<Readonly<AdministratorMenuBulkUnarchivePayload>, WithLocale>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      // The same collision `create` refuses: the slug names the item, and
      // restoring over a live one leaves two equal entries. The slug already
      // accepted in this batch counts as taken, or two trashed items with one
      // slug came back together; a parent in the batch comes back with it.
      const claimed = new Set<string>()
      const requested = new Set(payload.ids)
      const eligible: string[] = []

      for (const menu of await this.menus.findTrashedByIds(payload.ids)) {
        let parentTrashed = false
        if (menu.parent && !requested.has(menu.parent))
          parentTrashed = !(await this.menus.findActiveById(menu.parent))
        const restored = menu.restoreFromTrash({
          slugTaken:
            claimed.has(menu.slug) || (await this.menus.slugTaken(menu.slug)),
          parentTrashed,
        })
        // The batch skips silently; the single route answers 409 with why.
        if (restored.isLeft()) continue

        claimed.add(menu.slug)
        eligible.push(menu.id)
      }

      const modified = await this.menus.restore(eligible)

      return right({ modified })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/menus > bulk-unarchive][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_MENU_BULK_UNARCHIVE_ERROR',
        ),
      )
    }
  }
}
