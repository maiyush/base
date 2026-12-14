import { MENU_ITEM_TYPE } from '#/lib/entity'
import { groupByParent } from '#/lib/menu/menu-ref'
import { isSafeHref } from '@lowcodejs/shared'
import type { AdministratorMenuShowResponse } from '@lowcodejs/shared'

import { sortByPosition } from './menu'

export type InitialMenuRoute =
  // `path` is relative to the workspace (`/tables/x`): the URL comes from the database, so
  // it was never a really typed `to`. The consumer prefixes it with `/w/<slug>`.
  { type: 'internal'; path: string } | { type: 'external'; href: string }

function toInitialRoute(
  menu: AdministratorMenuShowResponse,
): InitialMenuRoute | null {
  if (!menu.url) return null

  // The guard stays here, and not in each consumer: the three that navigate to the
  // initial route (sidebar, profile, sign-in) are copies of the same decision, and
  // copies are what diverge; two of them have already been
  // unguarded. The `external` branch requires `https?://` right below, but the
  // `internal` one accepted whatever came: a menu of another type with
  // `url: 'javascript:...'` fell there and reached `location.assign`.
  if (!isSafeHref(menu.url)) return null

  if (menu.type === MENU_ITEM_TYPE.EXTERNAL && /^https?:\/\//i.test(menu.url)) {
    return { type: 'external', href: menu.url }
  }

  return {
    type: 'internal',
    // Path relative to the workspace. Before, this was forced into the route
    // union with an `as`; since the URL comes from the database, the cast was a lie,
    // now the type says what the value really is.
    path: menu.url.replace(/\/$/, ''),
  }
}

/**
 * `parent` comes from the database, so nothing prevents a loop (A child of B, B child of
 * A). Without `seen` the recursion does not end and the post-login redirect freezes the tab.
 */
function findFirstNavigableDescendant(
  menu: AdministratorMenuShowResponse,
  childrenByParent: Map<string | null, Array<AdministratorMenuShowResponse>>,
  seen: Set<string> = new Set(),
): AdministratorMenuShowResponse | null {
  if (seen.has(menu._id)) return null
  seen.add(menu._id)

  const children = sortByPosition(childrenByParent.get(menu._id) ?? [])

  for (const child of children) {
    const childRoute = toInitialRoute(child)
    if (childRoute) return child

    const descendant = findFirstNavigableDescendant(
      child,
      childrenByParent,
      seen,
    )
    if (descendant) return descendant
  }

  return null
}

export function resolveInitialMenuRoute(
  menus: Array<AdministratorMenuShowResponse>,
): InitialMenuRoute | null {
  const activeMenus = menus.filter((menu) => !menu.trashed)
  const initialMenu = activeMenus.find((menu) => menu.isInitial)

  if (!initialMenu) return null

  const directRoute = toInitialRoute(initialMenu)
  if (directRoute) return directRoute

  const childrenByParent = groupByParent(activeMenus)
  const firstDescendant = findFirstNavigableDescendant(
    initialMenu,
    childrenByParent,
  )

  if (firstDescendant) return toInitialRoute(firstDescendant)
  return null
}
