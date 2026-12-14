import { sortByPosition } from '#/lib/menu/menu'
import { mapMenuTree, menuParentId } from '#/lib/menu/menu-ref'
import type {
  AdministratorMenuReorderPayload,
  AdministratorMenuShowResponse,
} from '@lowcodejs/shared'

/** Reorder only the root or the whole tree. */
export type ReorderScope = 'all' | 'root'

/** `id` repeats `menu._id` so the tree fits the `#/lib/tree-nodes` operations. */
export type MenuTreeNode = {
  id: string
  menu: AdministratorMenuShowResponse
  children: Array<MenuTreeNode>
}

export function buildTree(
  menus: Array<AdministratorMenuShowResponse>,
): Array<MenuTreeNode> {
  // Already in position order: each sibling group inherits the order when built.
  return mapMenuTree<MenuTreeNode>(sortByPosition(menus), (menu, children) => ({
    id: menu._id,
    menu,
    children,
  }))
}

export function findParentIdByNodeId(
  nodes: Array<MenuTreeNode>,
  nodeId: string,
  parentId: string | null = null,
): string | null | undefined {
  for (const node of nodes) {
    if (node.menu._id === nodeId) return parentId

    const found = findParentIdByNodeId(node.children, nodeId, node.menu._id)
    if (found !== undefined) return found
  }

  return undefined
}

export function flattenPayload(
  nodes: Array<MenuTreeNode>,
  scope: ReorderScope,
): AdministratorMenuReorderPayload['items'] {
  const items: AdministratorMenuReorderPayload['items'] = []

  // The root also holds whoever has a parent outside the list -- the parent went to the
  // trash. Saving `parent: null` on it took it out of the tree for good: restoring
  // the parent did not bring the child back. That one keeps the parent it already had.
  const inTree = new Set<string>()
  const collect = (children: Array<MenuTreeNode>): void => {
    for (const node of children) {
      inTree.add(node.menu._id)
      collect(node.children)
    }
  }
  collect(nodes)
  const rootParentOf = (menu: AdministratorMenuShowResponse): string | null => {
    const parent = menuParentId(menu)
    if (parent && !inTree.has(parent)) return parent
    return null
  }

  if (scope === 'root') {
    return nodes.map((node, order) => ({
      _id: node.menu._id,
      parent: rootParentOf(node.menu),
      order,
    }))
  }

  function append(children: Array<MenuTreeNode>, parent: string | null): void {
    children.forEach((node, order) => {
      let nodeParent = parent
      if (parent === null) nodeParent = rootParentOf(node.menu)
      items.push({ _id: node.menu._id, parent: nodeParent, order })
      append(node.children, node.menu._id)
    })
  }

  append(nodes, null)

  return items
}
