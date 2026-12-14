import type { CatNode } from '#/lib/document-helpers'
import { walkTree } from '#/lib/tree-nodes'

/** The parent of each tree node (`null` at the root). */
export function buildParentMap(
  nodes: ReadonlyArray<CatNode>,
): Map<string, string | null> {
  const map = new Map<string, string | null>()
  walkTree(nodes, (node, _depth, parentId) => map.set(node.id, parentId))
  return map
}

export function getAncestors(
  id: string,
  parentMap: ReadonlyMap<string, string | null>,
): Array<string> {
  const out: Array<string> = []
  let cur: string | null | undefined = id
  while (cur) {
    const p = parentMap.get(cur)
    if (!p) break
    out.push(p)
    cur = p
  }
  return out
}

/**
 * A 24 px+ touch area on the phone (WCAG 2.5.8) for the icon buttons and the
 * index titles, without changing the design: the `::after` grows the target, like
 * shadcn `SidebarMenuAction`. On desktop (`md`) the pseudo goes away (FE-096).
 */
export const TOUCH_TARGET =
  'relative after:absolute after:-inset-1 md:after:hidden'
