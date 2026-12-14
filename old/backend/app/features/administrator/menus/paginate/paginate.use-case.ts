import { left, right, OrderParams } from '@lowcodejs/shared'
import type {
  Either,
  Menu as Entity,
  OrderParam,
  Merge,
  AdministratorMenuPaginatePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ResponseEnvelope } from '#core/response'
import type { Paginated } from '#core/response'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  MENU_SORT_PATH,
  MenuRepository,
} from '#repositories/menu/menu.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, Paginated<Entity>>
type Payload = Merge<Readonly<AdministratorMenuPaginatePayload>, WithLocale>

/** Total over the validator's `order-*`: a new parameter there breaks here. */
const SORT_PATH = {
  ...MENU_SORT_PATH,
  'order-owner': 'owner.name',
} as const satisfies Record<OrderParam<Payload>, string>

@Service()
export default class AdministratorMenuPaginateUseCase {
  constructor(
    private readonly menus: MenuRepository,
    private readonly i18n: I18nService,
  ) {}

  private sortByPosition(menus: Entity[], direction: 'asc' | 'desc'): Entity[] {
    return [...menus].sort((a, b) => {
      const orderDiff = (a.order ?? 0) - (b.order ?? 0)
      if (orderDiff !== 0) {
        if (direction === 'asc') return orderDiff
        return -orderDiff
      }

      return a.name.localeCompare(b.name)
    })
  }

  private flattenByHierarchy(
    menus: Entity[],
    direction: 'asc' | 'desc',
  ): Entity[] {
    const menuIds = new Set(menus.map((menu) => menu._id))
    const childrenByParent = new Map<string | null, Entity[]>()

    for (const menu of menus) {
      const parentId = menu.parent
      let groupKey: string | null = null
      if (parentId && menuIds.has(parentId)) groupKey = parentId
      const siblings = childrenByParent.get(groupKey) ?? []

      siblings.push(menu)
      childrenByParent.set(groupKey, siblings)
    }

    for (const [parentId, children] of childrenByParent.entries()) {
      childrenByParent.set(parentId, this.sortByPosition(children, direction))
    }

    const ordered: Entity[] = []

    function appendChildren(parentId: string | null): void {
      const children = childrenByParent.get(parentId) ?? []

      for (const child of children) {
        ordered.push(child)
        appendChildren(child._id)
      }
    }

    appendChildren(null)

    return ordered
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const sort = OrderParams.toSort(payload, SORT_PATH)

      const shouldUseHierarchyOrder =
        Object.keys(sort).length === 0 ||
        (Object.keys(sort).length === 1 && Boolean(sort.order))

      let menus: Entity[]
      let total: number

      if (shouldUseHierarchyOrder) {
        const allMenus = await this.menus.listMatching(
          { search: payload.search, trashed: payload.trashed ?? false },
          payload['order-position'] ?? 'asc',
        )

        const orderedMenus = this.flattenByHierarchy(
          allMenus,
          payload['order-position'] ?? 'asc',
        )
        const start = (payload.page - 1) * payload.perPage
        const end = start + payload.perPage

        menus = orderedMenus.slice(start, end)
        total = orderedMenus.length
      } else {
        // The `sort` used to be built and never reached the query: every
        // `order-*` but position was ignored.
        const criteria = {
          search: payload.search,
          trashed: payload.trashed ?? false,
        }
        menus = await this.menus.pageMatching({
          ...criteria,
          sort,
          skip: (payload.page - 1) * payload.perPage,
          limit: payload.perPage,
        })
        total = await this.menus.countMatching(criteria)
      }

      const meta = ResponseEnvelope.buildMeta(total, payload)

      return right({
        meta,
        data: menus,
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/menus > paginate][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_MENU_PAGINATE_ERROR',
        ),
      )
    }
  }
}
