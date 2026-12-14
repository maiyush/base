import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  AdministratorMenuShowPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type {
  MenuRef,
  MenuShowView,
} from '#features/administrator/menus/menus.presenter'
import { MenuPresenter } from '#features/administrator/menus/menus.presenter'
import { MenuRepository } from '#repositories/menu/menu.repository'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, MenuShowView>
type Payload = Merge<Readonly<AdministratorMenuShowPayload>, WithLocale>

@Service()
export default class AdministratorMenuShowUseCase {
  constructor(
    private readonly menus: MenuRepository,
    private readonly tables: TableRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      // Trash included: the detail opens a trashed item to offer restore or
      // delete. Children, parent and table below stay filtered.
      const menu = await this.menus.detail(payload._id)

      if (!menu)
        return left(
          HTTPException.NotFound(t('menu.not_found'), 'MENU_NOT_FOUND'),
        )

      const children = await this.menus.listActiveChildrenView(menu._id)

      let parent: MenuRef | null = null
      if (menu.parent !== null) {
        const found = await this.menus.findActiveById(menu.parent)
        if (found) parent = MenuPresenter.ref(found)
      }

      let table: MenuRef | null = null
      if (menu.table) {
        const found = await this.tables.activeDetail(menu.table)
        if (found) {
          table = {
            _id: found._id.toString(),
            name: found.name,
            slug: found.slug,
          }
        }
      }

      return right(MenuPresenter.show(menu, { children, parent, table }))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/menus > show][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_MENU_SHOW_ERROR',
        ),
      )
    }
  }
}
