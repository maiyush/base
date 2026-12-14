import { populatedName, refId } from '#/lib/populated-ref'
import type { AdministratorMenuShowResponse } from '@lowcodejs/shared'

/**
 * `parent` and `table` arrive in two shapes: id (string) in the list, the
 * paginated one, create and update (which is what the model delivers) and an object in
 * `show`, the only endpoint that resolves the refs for the detail screen.
 *
 * These two helpers were the same `if` copied in four files.
 */

export function menuParentId(
  menu: AdministratorMenuShowResponse,
): string | null {
  if (!menu.parent) return null
  return refId(menu.parent)
}

export function menuTableId(
  menu: AdministratorMenuShowResponse,
): string | null {
  if (!menu.table) return null
  return refId(menu.table)
}

/**
 * Ref name for display. Only `show` resolves the object; with the raw id there is no
 * name, and the caller decides the fallback text.
 */
export function menuRefName(
  ref: { name: string } | string | null | undefined,
): string | null {
  if (!ref) return null
  return populatedName(ref)
}

/** All descendants of `rootId` (without it), by each menu's `parent` ref. */
export function getDescendantIds(
  menus: Array<AdministratorMenuShowResponse>,
  rootId: string,
): Set<string> {
  const descendants = new Set<string>()
  const queue = [rootId]

  let currentId = queue.shift()
  while (currentId !== undefined) {
    for (const menu of menus) {
      if (menuParentId(menu) === currentId && !descendants.has(menu._id)) {
        descendants.add(menu._id)
        queue.push(menu._id)
      }
    }
    currentId = queue.shift()
  }

  return descendants
}

/** Siblings by parent; a parent outside the list (filtered) becomes a root (`null`). */
export function groupByParent(
  menus: Array<AdministratorMenuShowResponse>,
): Map<string | null, Array<AdministratorMenuShowResponse>> {
  const menuIds = new Set(menus.map((menu) => menu._id))
  const childrenByParent = new Map<
    string | null,
    Array<AdministratorMenuShowResponse>
  >()

  for (const menu of menus) {
    const parentId = menuParentId(menu)
    let groupKey: string | null = null
    if (parentId && menuIds.has(parentId)) groupKey = parentId
    const siblings = childrenByParent.get(groupKey) ?? []

    siblings.push(menu)
    childrenByParent.set(groupKey, siblings)
  }

  return childrenByParent
}

/** The tree by `parent`, building each node with its children already built. */
export function mapMenuTree<T>(
  menus: Array<AdministratorMenuShowResponse>,
  toNode: (menu: AdministratorMenuShowResponse, children: Array<T>) => T,
): Array<T> {
  const childrenByParent = groupByParent(menus)
  const build = (menu: AdministratorMenuShowResponse): T =>
    toNode(menu, (childrenByParent.get(menu._id) ?? []).map(build))
  return (childrenByParent.get(null) ?? []).map(build)
}
