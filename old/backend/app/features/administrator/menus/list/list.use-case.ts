import {
  left,
  right,
  MENU_ITEM_TYPE,
  TABLE_PERMISSION,
} from '@lowcodejs/shared'
import type { Either, Menu as Entity, User, ValueOf } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { OptionalActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { MenuRepository } from '#repositories/menu/menu.repository'
import I18nService from '#services/i18n/i18n.service'
import MenuService from '#services/menu/menu.service'
import PermissionService from '#services/permission/permission.service'

type Response = Either<HTTPException, Entity[]>

type Payload = OptionalActor

// Table permission required per menu type that points to a table:
// a "tabela" option (list) uses the table's VIEW; a "formulario" uses
// CREATE_ROW (whoever can submit the form sees the option).
const TABLE_LINKED_PERMISSION: Partial<
  Record<ValueOf<typeof MENU_ITEM_TYPE>, ValueOf<typeof TABLE_PERMISSION>>
> = {
  [MENU_ITEM_TYPE.TABLE]: TABLE_PERMISSION.VIEW_TABLE,
  [MENU_ITEM_TYPE.FORM]: TABLE_PERMISSION.CREATE_ROW,
}

@Service()
export default class AdministratorMenuListUseCase {
  constructor(
    private readonly permissionService: PermissionService,
    private readonly menu: MenuService,
    private readonly menus: MenuRepository,
    private readonly i18n: I18nService,
  ) {}

  /**
   * A TABLE/FORM menu only shows up if the actor has the permission of the bound
   * table (list uses VIEW; form uses CREATE_ROW). A non-existent table
   * or one in the trash hides the option.
   *
   * The decision is the same as the table route's, through the permission's
   * `accessToTableId`, and not a second assembly of `authorize`: the copy here did not
   * pass `userRole`, `checkTableAccess` denied as a visitor, and every
   * table menu vanished for whoever was not MASTER while `GET
   * /tables/<slug>` answered 200 (2.22).
   */
  private async canAccessLinkedTable(
    tableId: string,
    requiredPermission: ValueOf<typeof TABLE_PERMISSION>,
    payload: Payload,
    user: User | null,
  ): Promise<boolean> {
    // A broken reference cannot bring down the sidebar feed: it degrades
    // to "no access" (hides the option), never to a 500 at login.
    try {
      const access = await this.permissionService.accessToTableId({
        tableId,
        requiredPermission,
        user,
        userId: payload.actor?.id,
        httpMethod: 'GET',
      })
      return access.isRight()
    } catch (error) {
      logger.error(
        { err: error },
        '[administrator/menus > list][linked-table][error]',
      )
      return false
    }
  }

  /**
   * The only menu route without `MANAGE_MENU`: it is the sidebar feed of any
   * authenticated user. The cut is here, by the `visibility` of the item and of the ancestors,
   * mirroring the frontend's `isMenuVisible`.
   */
  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const menus = await this.menus.listActiveView()

      const { user, privileged, userGroupIds } = await this.menu.visibilityFor(
        payload.actor?.id,
      )

      // The privileged one sees all menus.
      if (privileged) return right(menus)

      const byId = new Map<string, Entity>()
      for (const menu of menus) byId.set(String(menu._id), menu)

      // Per-table cache: the same table referenced by several menus is
      // evaluated only once.
      const tableAccessCache = new Map<string, boolean>()
      const visible: Entity[] = []

      for (const menu of menus) {
        if (!this.menu.isVisible(menu, byId, userGroupIds)) continue

        const requiredPermission = TABLE_LINKED_PERMISSION[menu.type]
        if (requiredPermission && menu.table) {
          const cacheKey = `${String(menu.table)}:${requiredPermission}`
          let canAccess = tableAccessCache.get(cacheKey)
          if (canAccess === undefined) {
            canAccess = await this.canAccessLinkedTable(
              String(menu.table),
              requiredPermission,
              payload,
              user,
            )
            tableAccessCache.set(cacheKey, canAccess)
          }
          if (!canAccess) continue
        }

        visible.push(menu)
      }

      return right(visible)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/menus > list][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_MENU_LIST_ERROR',
        ),
      )
    }
  }
}
