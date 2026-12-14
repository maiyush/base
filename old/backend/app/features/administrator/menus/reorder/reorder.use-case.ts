import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  AdministratorMenuReorderPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { Menu } from '#domain/menu/menu.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { MenuRepository } from '#repositories/menu/menu.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, null>

@Service()
export default class AdministratorMenuReorderUseCase {
  constructor(
    private readonly menus: MenuRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<Readonly<AdministratorMenuReorderPayload>, WithLocale>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      if (payload.items.length === 0) {
        return left(
          HTTPException.BadRequest(
            t('menu.reorder_items_empty'),
            'INVALID_PARAMETERS',
          ),
        )
      }

      const shouldUpdateParents = payload.items.some((item) =>
        Object.prototype.hasOwnProperty.call(item, 'parent'),
      )
      let commonParent: string | null | undefined
      const menuIds = new Set<string>()
      const nextParentById = new Map<string, string | null>()

      for (const item of payload.items) {
        const menu = await this.menus.findActiveById(item._id)

        if (!menu) {
          return left(
            HTTPException.NotFound(
              t({
                key: 'menu.reorder_item_not_found',
                params: { _id: item._id },
              }),
              'MENU_NOT_FOUND',
            ),
          )
        }

        menuIds.add(item._id)
        // `parent: null` is "to the root"; only its absence keeps the parent.
        // `??` treated both the same, and the item stayed under the old one.
        let nextParent = menu.parent
        if (item.parent !== undefined) nextParent = item.parent
        nextParentById.set(item._id, nextParent)

        if (!shouldUpdateParents) {
          if (commonParent === undefined) {
            commonParent = menu.parent
          } else if (menu.parent !== commonParent) {
            return left(
              HTTPException.BadRequest(
                t('menu.reorder_same_parent'),
                'INVALID_PARAMETERS',
              ),
            )
          }
        }
      }

      if (shouldUpdateParents) {
        // The hierarchy as it will be: the stored parents, with the batch on
        // top. Climbing only the batch let a cycle closed by a parent already
        // in the database pass: one item pointing to its own descendant.
        const parentOf = await this.menus.parentsOfActive()
        for (const [id, parent] of nextParentById) parentOf.set(id, parent)

        for (const item of payload.items) {
          const parent = nextParentById.get(item._id) ?? null

          if (parent === item._id) {
            return left(
              HTTPException.BadRequest(
                t('menu.reorder_self_parent'),
                'INVALID_PARAMETERS',
              ),
            )
          }

          if (parent && !menuIds.has(parent)) {
            const parentMenu = await this.menus.findActiveById(parent)
            if (!parentMenu) {
              return left(
                HTTPException.NotFound(
                  t({
                    key: 'menu.reorder_parent_not_found',
                    params: { parent },
                  }),
                  'MENU_NOT_FOUND',
                ),
              )
            }
          }

          if (Menu.closesCycle(item._id, parent, parentOf)) {
            return left(
              HTTPException.BadRequest(
                t('menu.invalid_hierarchy'),
                'INVALID_PARAMETERS',
              ),
            )
          }
        }
      }

      await this.menus.place(
        payload.items.map((item) => {
          // The same fallback as the check above (`nextParentById`): an item
          // without `parent` in a mixed batch keeps its current parent instead
          // of going to the root.
          if (!shouldUpdateParents) return { id: item._id, order: item.order }
          return {
            id: item._id,
            order: item.order,
            parent: nextParentById.get(item._id) ?? null,
          }
        }),
      )

      return right(null)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/menus > reorder][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_MENU_REORDER_ERROR',
        ),
      )
    }
  }
}
