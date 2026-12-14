import { isSafeHref } from '@lowcodejs/shared'
import { AREA_CAPABILITY, MENU_ITEM_TYPE } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { Menu } from '#domain/menu/menu.entity'
import { MenuRepository } from '#repositories/menu/menu.repository'
import { UserRepository } from '#repositories/user/user.repository'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

import type { PackagedMenu } from './import-table.types'

export type ImportMenuInput = {
  menus: PackagedMenu[]
  tableSlugToInfo: Map<
    string,
    { originalSlug: string; newSlug: string; tableId?: string }
  >
  ownerId: string
  menuRenames: Map<string, { name: string; slug: string }>
}

/** The same ceiling as `html` in the menu validator (`menu/menus`). */
const MAX_MENU_HTML = 500_000

/**
 * The menu branch that comes inside a tables package.
 *
 * It was ~130 lines inside `ImportTableUseCase`, which already had 1693: it remaps
 * each item's id to the id of the table created now, rebuilds the parent tree and
 * disambiguates a conflicting slug. It is another entity — none of it is about importing a
 * table — and it is the mirror of `ExportMenuContract`, which left the export
 * use-case for the same reason.
 */
@Service()
export default class ImportMenuService {
  constructor(
    private readonly menus: MenuRepository,
    private readonly users: UserRepository,
    private readonly authority: UserGroupAuthorityService,
  ) {}

  /**
   * The item ids that show up as the **parent** of another. A parent item is reused
   * when it already exists, so it never conflicts — whoever decides that in conflict
   * detection needs the same answer the import uses when building the tree.
   */
  parentOriginalIds(menus: PackagedMenu[]): Set<string> {
    return new Set(
      menus.map((m) => m.parent).filter((p): p is string => Boolean(p)),
    )
  }

  /**
   * Whether the actor may create the package's menus. Creating a menu through the screen requires
   * MANAGE_MENU; the package is not a side door. Without the capability, the tables
   * go in and the menus do not — and conflict detection ignores them too.
   */
  async canImport(ownerId: string): Promise<boolean> {
    const actor = await this.users.findActiveView(ownerId)
    if (await this.authority.isMaster(actor)) return true
    const capabilities = await this.authority.resolveCapabilities(actor)
    return capabilities.has(AREA_CAPABILITY.MANAGE_MENU)
  }

  /** Returns how many menu items were created. */
  async apply(args: ImportMenuInput): Promise<number> {
    const { menus, tableSlugToInfo, ownerId, menuRenames } = args
    if (menus.length === 0) return 0
    if (!(await this.canImport(ownerId))) return 0

    const tableSlugMap = new Map<string, { id: string; newSlug: string }>()
    for (const info of tableSlugToInfo.values()) {
      if (info.tableId) {
        tableSlugMap.set(info.originalSlug, {
          id: info.tableId,
          newSlug: info.newSlug,
        })
      }
    }

    const byOriginalId = new Map<string, PackagedMenu>()
    for (const m of menus) byOriginalId.set(m._originalId, m)

    const parentOriginalIds = this.parentOriginalIds(menus)
    const newIdByOriginalId = new Map<string, string>()
    const created = new Set<string>()
    // Parent under construction: a cycle in the package (A -> B -> A) recursed endlessly.
    const visiting = new Set<string>()
    let importedCount = 0

    const createMenu = async (menu: PackagedMenu): Promise<void> => {
      if (created.has(menu._originalId)) return
      if (visiting.has(menu._originalId)) return
      visiting.add(menu._originalId)
      // The parent is born before the child.
      if (menu.parent) {
        const parent = byOriginalId.get(menu.parent)
        if (parent && !created.has(parent._originalId)) {
          await createMenu(parent)
        }
      }

      const isParent = parentOriginalIds.has(menu._originalId)

      // An already existing parent menu is REUSED; the children start pointing
      // to the existing item instead of recreating it.
      if (isParent) {
        const existingParent = await this.menus.findActiveBySlug(menu.slug)
        if (existingParent) {
          newIdByOriginalId.set(menu._originalId, existingParent.id)
          created.add(menu._originalId)
          return
        }
      }

      // Conflicting leaf items may have been renamed; parents never.
      let rename: ReturnType<typeof menuRenames.get> = undefined
      if (!isParent) rename = menuRenames.get(menu.slug)
      const slug = rename?.slug ?? menu.slug
      const name = rename?.name ?? menu.name

      let tableId: string | null = null
      let url: string | null = menu.url
      let type = menu.type
      // The rules that creation through the screen applies (`menu/menus`): safe link and
      // html ceiling. The package comes from outside and went straight to `insert`.
      if (url && !isSafeHref(url)) {
        type = MENU_ITEM_TYPE.SEPARATOR
        url = null
      }
      let html = menu.html
      if (html && html.length > MAX_MENU_HTML) html = null
      if (menu.tableSlug) {
        const ref = tableSlugMap.get(menu.tableSlug)
        if (ref) {
          tableId = ref.id
          if (type === MENU_ITEM_TYPE.TABLE) {
            url = '/tables/'.concat(ref.newSlug)
          } else if (type === MENU_ITEM_TYPE.FORM) {
            url = '/tables/'.concat(ref.newSlug).concat('/row/create')
          }
        } else {
          // The linked table was left out of the package: it becomes a separator.
          type = MENU_ITEM_TYPE.SEPARATOR
          url = null
        }
      }

      let parentId: string | null = null
      if (menu.parent) parentId = newIdByOriginalId.get(menu.parent) ?? null

      try {
        const born = Menu.create({
          id: this.menus.nextId(),
          name,
          slug,
          type,
          table: tableId,
          parent: parentId,
          url,
          html,
          owner: ownerId,
          order: menu.order,
          isInitial: false,
          extension: menu.extension ?? null,
        })
        // Never initial, so never refused; the branch only narrows the type.
        if (born.isLeft()) return
        await this.menus.create(born.value)
        newIdByOriginalId.set(menu._originalId, born.value.id)
        created.add(menu._originalId)
        importedCount++
      } catch (err) {
        logger.error({ err: err }, '[tools > import-table][menu-create]')
      }
    }

    for (const menu of menus) {
      await createMenu(menu)
    }

    return importedCount
  }
}
