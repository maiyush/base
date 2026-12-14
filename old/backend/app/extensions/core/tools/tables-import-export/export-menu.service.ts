import { MENU_ITEM_TYPE } from '@lowcodejs/shared'
import type { Menu, Table } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { MenuRepository } from '#repositories/menu/menu.repository'
import { ObjectIds } from '#repositories/shared/object-id'

import type { ExportedMenu } from './export-table.types'

/**
 * The menu branch that comes along with the exported tables.
 *
 * It was ~70 lines inside `ExportTableUseCase`, which already had 518: they climb the
 * tree up to the root so as not to export an orphan item, and demote to a separator the
 * item that points to a table that was left out. It is another entity and another
 * query — none of it is about exporting a table.
 */
@Service()
export default class ExportMenuService {
  constructor(private readonly menus: MenuRepository) {}

  async forTables(tables: Table[]): Promise<ExportedMenu[]> {
    const tableIds = new Set(tables.map((t) => String(t._id)))
    const tableIdToSlug = new Map(
      tables.map((t) => [String(t._id), t.slug] as const),
    )

    const allMenus = await this.menus.listActiveView()

    const linkedMenus = allMenus.filter(
      (menu) => menu.table && tableIds.has(String(menu.table)),
    )

    if (linkedMenus.length === 0) return []

    const menuById = new Map<string, Menu>()
    for (const m of allMenus) menuById.set(String(m._id), m)

    const collected = new Map<string, Menu>()
    for (const start of linkedMenus) {
      let current: Menu | undefined = start
      while (current) {
        const id = String(current._id)
        if (collected.has(id)) break
        collected.set(id, current)
        const parentId = ObjectIds.idOfOrNull(current.parent)
        current = undefined
        if (parentId) current = menuById.get(parentId)
      }
    }

    return Array.from(collected.values()).map((menu) => {
      const tid = ObjectIds.idOfOrNull(menu.table)
      let knownTableSlug: string | null = null
      if (tid) knownTableSlug = tableIdToSlug.get(tid) ?? null

      let type = menu.type
      let tableSlug: string | null = knownTableSlug
      let url = menu.url

      if (
        (type === MENU_ITEM_TYPE.TABLE || type === MENU_ITEM_TYPE.FORM) &&
        !knownTableSlug
      ) {
        type = MENU_ITEM_TYPE.SEPARATOR
        tableSlug = null
        url = null
      }

      return {
        _originalId: String(menu._id),
        name: menu.name,
        slug: menu.slug,
        type,
        parent: ObjectIds.idOfOrNull(menu.parent) || null,
        url,
        html: menu.html ?? null,
        order: menu.order,
        isInitial: menu.isInitial,
        tableSlug,
        extension: menu.extension ?? null,
      }
    })
  }
}
