import type { Icon } from '@phosphor-icons/react'
import {
  ArrowSquareOutIcon,
  FileTextIcon,
  ListIcon,
  PlusCircleIcon,
  TableIcon,
  WrenchIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'

import { activeExtensionsQueryOptions } from '#/integrations/tanstack-query/queries/extension'
import type { ActiveExtension } from '#/integrations/tanstack-query/queries/extension'
import { menusAllQueryOptions } from '#/integrations/tanstack-query/queries/menu'
import { profileQueryOptions } from '#/integrations/tanstack-query/queries/user'
import { EXTENSION_TYPE, MENU_ITEM_TYPE } from '#/lib/entity'
import { getStaticMenusByCapabilities } from '#/lib/menu/menu'
import { mapMenuTree, menuParentId } from '#/lib/menu/menu-ref'
import type { MenuGroupItem, MenuItem, MenuRoute } from '#/lib/menu/menu-route'
import { userSatisfiesBinding } from '#/lib/permission'
import { resolvePhosphorIcon } from '#/lib/phosphor-icon'
import type { AdministratorMenuShowResponse, Merge } from '@lowcodejs/shared'

import { usePlaneAccess } from './use-plane-access'
import { useSessionQuery } from './use-session'

// Keeps the menu (and its children) only if it and all its ancestors are
// visible to the user. "A hidden parent hides the subtree".
function isMenuVisible(
  menu: AdministratorMenuShowResponse,
  byId: Map<string, AdministratorMenuShowResponse>,
  userGroupIds: Set<string>,
): boolean {
  const guard = new Set<string>()
  let current: AdministratorMenuShowResponse | undefined = menu

  while (current) {
    if (guard.has(current._id)) break
    guard.add(current._id)

    if (!userSatisfiesBinding(current.visibility, userGroupIds)) return false

    const parentId = menuParentId(current)
    if (!parentId) break
    current = byId.get(parentId)
  }

  return true
}

const TYPE_ICONS: Record<string, Icon> = {
  [MENU_ITEM_TYPE.TABLE]: TableIcon,
  [MENU_ITEM_TYPE.PAGE]: FileTextIcon,
  [MENU_ITEM_TYPE.FORM]: PlusCircleIcon,
  [MENU_ITEM_TYPE.EXTERNAL]: ArrowSquareOutIcon,
  [MENU_ITEM_TYPE.EXTENSION_MODULE]: WrenchIcon,
}

type MenuWithChildren = Merge<
  AdministratorMenuShowResponse,
  { children?: Array<MenuWithChildren> }
>

/**
 * The hierarchical menu tree. A menu whose parent is not in the list becomes a root.
 */
function buildMenuTree(
  menus: Array<AdministratorMenuShowResponse>,
): Array<MenuWithChildren> {
  return mapMenuTree<MenuWithChildren>(menus, (menu, children) => ({
    ...menu,
    children,
  }))
}

/** Converts the menus to MenuRoute items, skipping the ones that do not become items. */
function convertMenusToItems(menus: Array<MenuWithChildren>): Array<MenuItem> {
  const items: Array<MenuItem> = []
  for (const menu of menus) {
    const item = convertMenuToItem(menu)
    if (item) items.push(item)
  }
  return items
}

/**
 * Converts a menu with children to a MenuRoute item (recursive)
 */
function convertMenuToItem(menu: MenuWithChildren): MenuItem | null {
  const base = {
    title: menu.name,
    icon: TYPE_ICONS[menu.type] ?? ListIcon,
    iconUrl: menu.icon ?? null,
    type: menu.type,
  }
  const children = menu.children ?? []

  // Menu with URL: with children it is a CollapsibleItem, without children a LinkItem
  if (menu.url) {
    if (children.length > 0) {
      return { ...base, url: menu.url, items: convertMenusToItems(children) }
    }
    return { ...base, url: menu.url }
  }

  // Menu without URL (separator or parent)
  if (children.length > 0) {
    return { ...base, items: convertMenusToItems(children) }
  }

  // SEPARATOR without children: render as a visible item (label)
  if (menu.type === MENU_ITEM_TYPE.SEPARATOR) {
    return { ...base, items: [] }
  }

  // Fallback: menu without URL and without children (should not happen)
  return null
}

/**
 * Converts the dynamic menu tree to the MenuRoute format
 */
function convertToMenuRoute(menuTree: Array<MenuWithChildren>): MenuRoute {
  const items = convertMenusToItems(menuTree)

  // Returns a single group without a title (empty title = no label)
  if (items.length > 0) return [{ title: '', items }]
  return []
}

function buildToolItems(extensions: Array<ActiveExtension>): Array<MenuItem> {
  return extensions
    .filter((extension) => extension.type === EXTENSION_TYPE.TOOL)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map<MenuItem>((extension) => ({
      title: extension.name,
      icon: resolvePhosphorIcon(extension.icon),
      url: `/tools/${extension.pkg}/${extension.extensionId}`,
    }))
}

/** A URL do item "Ferramentas" do menu estatico (`lib/menu/menu.ts`). */
const TOOLS_URL = '/tools'

/**
 * Injects the enabled tools as children of the static menu "Ferramentas" item.
 * When there are tools, the item becomes a CollapsibleItem; without tools, it stays a link
 * to `/tools` (listing page).
 */
function injectToolsIntoMenu(
  staticMenu: MenuRoute,
  toolItems: Array<MenuItem>,
): MenuRoute {
  if (toolItems.length === 0) return staticMenu

  return staticMenu.map((group) => ({
    ...group,
    items: group.items.map((item) => {
      // By URL, not by title: the label is UI text and changes.
      if (item.url !== TOOLS_URL) return item
      return {
        ...item,
        items: toolItems,
      }
    }),
  }))
}

/**
 * Hook to get dynamic menus combined with static menus
 */
export function useMenuDynamic(): {
  menu: Array<MenuGroupItem>
  isLoading: boolean
} {
  // 1. Fetch dynamic menus from the API (only with a session)
  const { data: dynamicMenusData, isLoading } = useSessionQuery(
    menusAllQueryOptions(),
  )

  // Stable reference for the `useMemo`s below while the list has not arrived.
  const menuData = dynamicMenusData ?? []

  // Current plane access, as the backend resolved it. The closure hides options
  // by visibility; `privileged` (MASTER/ADMINISTRATOR) sees every **dynamic**
  // menu, the same rule `menu/list` applies on the other side; `master` is
  // another ruler, for the **system** areas, where `PermissionMiddleware` bypasses
  // only MASTER; letting ADMINISTRATOR through would show Groups, Settings,
  // Tools and Workspaces for the API to refuse later.
  const user = useQuery(profileQueryOptions()).data ?? null
  const { groupIds: userGroupIds, privileged, master } = usePlaneAccess()

  // Filters menus by visibility (honoring the ancestors).
  function computeVisibleMenuData(): Array<AdministratorMenuShowResponse> {
    if (privileged) return menuData
    const byId = new Map(menuData.map((menu) => [menu._id, menu]))
    return menuData.filter((menu) => isMenuVisible(menu, byId, userGroupIds))
  }
  const visibleMenuData = computeVisibleMenuData()

  // 2. Build the hierarchical tree

  const dynamicMenuTree = buildMenuTree(visibleMenuData)

  // 3. Convert dynamic menus to the MenuRoute format

  const dynamicMenuRoute = convertToMenuRoute(dynamicMenuTree)

  // 4. Get static menus based on the user capabilities (before and after)
  function computeBefore(): { before: MenuRoute; after: MenuRoute } {
    return getStaticMenusByCapabilities(user?.capabilities, master, privileged)
  }
  const { before: staticMenusBefore, after: staticMenusAfter } = computeBefore()

  // 5. Fetch active extensions and build the tool items
  const { data: activeExtensions } = useSessionQuery(
    activeExtensionsQueryOptions(),
  )
  const toolItems = buildToolItems(activeExtensions ?? [])

  const staticMenusAfterWithTools = injectToolsIntoMenu(
    staticMenusAfter,
    toolItems,
  )

  // 6. Combine: Tables, Dynamic, Account/System (with injected tools)
  let dynamicPart: MenuRoute = dynamicMenuRoute
  if (isLoading) {
    dynamicPart = [{ title: '', items: [], isLoading: true }]
  }
  const combinedMenu = [
    ...staticMenusBefore,
    ...dynamicPart,
    ...staticMenusAfterWithTools,
  ]

  // Menu urls (from the database or static) are absolute and carry no
  // prefix: the screens live at the root, and the active plane comes from the cookie (the
  // `X-Workspace` header), not the URL.
  return { menu: combinedMenu, isLoading }
}
