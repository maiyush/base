import { closestCenter } from '@dnd-kit/collision'
import type { DragEndEvent, DragOverEvent } from '@dnd-kit/dom'
import { SortableKeyboardPlugin } from '@dnd-kit/dom/sortable'
import { arrayMove } from '@dnd-kit/helpers'
import { ArrowDownIcon, ArrowUpIcon, FolderIcon } from '@phosphor-icons/react'
import type { Icon } from '@phosphor-icons/react'
import type { ReactNode } from 'react'

import { dragData } from '#/lib/dnd'
import type { Merge } from '@lowcodejs/shared'

/**
 * Immutable operations over a `{ id, children? }` tree and the drag drop
 * calculation. They were copies in `TreeEditor` (field categories), in the
 * document index (`document-sidebar`) and in menu reordering (`menu-tree`).
 */
export type TreeNodeShape<T> = { id: string; children?: Array<T> }

/** Tree node of `TreeEditor`/`TreeList` (field categories). */
export type TreeNode = {
  readonly id: string
  readonly label: string
  readonly icon?: ReactNode
  readonly children?: Array<TreeNode>
  readonly selectable?: boolean
  readonly metadata?: unknown
}

export type DropMode = 'before' | 'after' | 'nest' | null

/** The icon of each drop target, drawn on the node during the drag. */
export const DROP_ICON: Record<NonNullable<DropMode>, Icon> = {
  before: ArrowUpIcon,
  after: ArrowDownIcon,
  nest: FolderIcon,
}

export function findNodeById<T extends TreeNodeShape<T>>(
  nodes: Array<T>,
  nodeId: string,
): T | null {
  for (const node of nodes) {
    if (node.id === nodeId) return node
    if (node.children?.length) {
      const found = findNodeById(node.children, nodeId)
      if (found) return found
    }
  }
  return null
}

/** Each node in pre-order, with its depth and the parent id. */
export function walkTree<
  T extends { readonly id: string; readonly children?: ReadonlyArray<T> },
>(
  nodes: ReadonlyArray<T>,
  visit: (node: T, depth: number, parentId: string | null) => void,
  depth = 0,
  parentId: string | null = null,
): void {
  for (const node of nodes) {
    visit(node, depth, parentId)
    if (node.children?.length) {
      walkTree(node.children, visit, depth + 1, node.id)
    }
  }
}

export function findNodeAndRemove<T extends TreeNodeShape<T>>(
  nodes: Array<T>,
  nodeId: string,
): { updated: Array<T>; removed: T | null } {
  let removed: T | null = null
  const updated = nodes
    .map((node) => {
      if (node.id === nodeId) {
        removed = node
        return null
      }
      if (node.children?.length) {
        const result = findNodeAndRemove(node.children, nodeId)
        if (result.removed) {
          removed = result.removed
          return { ...node, children: result.updated }
        }
      }
      return node
    })
    .filter((node): node is T => node !== null)
  return { updated, removed }
}

export function insertNodeAt<T extends TreeNodeShape<T>>(
  nodes: Array<T>,
  parentId: string | null,
  index: number,
  node: T,
): Array<T> {
  if (!parentId) {
    const next = [...nodes]
    next.splice(index, 0, node)
    return next
  }
  return nodes.map((n) => {
    if (n.id === parentId) {
      let children: Array<T> = []
      if (n.children) children = [...n.children]
      children.splice(index, 0, node)
      return { ...n, children }
    }
    if (n.children?.length) {
      return {
        ...n,
        children: insertNodeAt(n.children, parentId, index, node),
      }
    }
    return n
  })
}

/** The tree with the label of node `nodeId` changed. */
export function updateNodeLabel<
  T extends Merge<TreeNodeShape<T>, { label: string }>,
>(nodes: Array<T>, nodeId: string, label: string): Array<T> {
  return nodes.map((node) => {
    if (node.id === nodeId) return { ...node, label }
    if (node.children?.length) {
      return {
        ...node,
        children: updateNodeLabel(node.children, nodeId, label),
      }
    }
    return node
  })
}

export function reorderInTree<T extends TreeNodeShape<T>>(
  nodes: Array<T>,
  parentId: string | null,
  activeId: string,
  overId: string,
): Array<T> {
  if (!parentId) {
    const oldIndex = nodes.findIndex((node) => node.id === activeId)
    const newIndex = nodes.findIndex((node) => node.id === overId)
    if (oldIndex === -1 || newIndex === -1) return nodes
    return arrayMove(nodes, oldIndex, newIndex)
  }

  return nodes.map((node) => {
    if (node.id === parentId) {
      const children: Array<T> = node.children ?? []
      const oldIndex = children.findIndex((child) => child.id === activeId)
      const newIndex = children.findIndex((child) => child.id === overId)
      if (oldIndex === -1 || newIndex === -1) return node
      return {
        ...node,
        children: arrayMove(children, oldIndex, newIndex),
      }
    }
    if (node.children?.length) {
      return {
        ...node,
        children: reorderInTree(node.children, parentId, activeId, overId),
      }
    }
    return node
  })
}

/** The sibling list containing the node, with the parent id (`null` at the root). */
export function siblingsOf<T extends TreeNodeShape<T>>(
  nodes: Array<T>,
  nodeId: string,
  parentId: string | null = null,
): { readonly parentId: string | null; readonly siblings: Array<T> } | null {
  if (nodes.some((node) => node.id === nodeId)) {
    return { parentId, siblings: nodes }
  }
  for (const node of nodes) {
    if (!node.children?.length) continue
    const found = siblingsOf(node.children, nodeId, node.id)
    if (found) return found
  }
  return null
}

/**
 * The tree with the node swapped with the sibling above (`-1`) or below
 * (`1`): the click "move" action, the single-pointer alternative to dragging
 * (`frontend.md` §10.10). `null` at the edge of the list or without the node.
 */
export function moveNodeByStep<T extends TreeNodeShape<T>>(
  nodes: Array<T>,
  nodeId: string,
  step: -1 | 1,
): Array<T> | null {
  const found = siblingsOf(nodes, nodeId)
  if (!found) return null
  const index = found.siblings.findIndex((node) => node.id === nodeId)
  const neighbor = found.siblings[index + step]
  if (!neighbor) return null
  return reorderInTree(nodes, found.parentId, nodeId, neighbor.id)
}

export function isDescendant<T extends TreeNodeShape<T>>(
  nodes: Array<T>,
  nodeId: string,
  possibleDescendantId: string,
): boolean {
  const root = findNodeById(nodes, nodeId)
  if (!root?.children?.length) return false
  const has = (list: Array<T>): boolean => {
    for (const n of list) {
      if (n.id === possibleDescendantId) return true
      if (n.children?.length && has(n.children)) return true
    }
    return false
  }
  return has(root.children)
}

/**
 * The tree after dropping `activeId` on `overId`. Same parent and without
 * nesting reorders among siblings; nesting puts it at the end of the target children; a
 * different parent goes into the target position. `null` when nothing changes: dropping inside
 * its own branch, or nesting the node into itself.
 */
export function moveNode<T extends TreeNodeShape<T>>(
  nodes: Array<T>,
  drop: {
    activeId: string
    overId: string
    activeParentId: string | null
    overParentId: string | null
    mode: DropMode
  },
): Array<T> | null {
  const { activeId, overId, activeParentId, overParentId } = drop
  if (
    (overParentId && isDescendant(nodes, activeId, overParentId)) ||
    isDescendant(nodes, activeId, overId)
  ) {
    return null
  }

  const shouldNest = drop.mode === 'nest'
  if (activeParentId === overParentId) {
    if (!shouldNest) {
      return reorderInTree(nodes, activeParentId, activeId, overId)
    }
    if (activeId === overId) return null
  }

  const { updated, removed } = findNodeAndRemove(nodes, activeId)
  if (!removed) return null

  if (shouldNest) {
    const childIndex = findNodeById(updated, overId)?.children?.length ?? 0
    return insertNodeAt(updated, overId, childIndex, removed)
  }

  let targetList = updated
  if (overParentId !== null) {
    targetList = findNodeById(updated, overParentId)?.children ?? []
  }
  const insertIndex = targetList.findIndex((item) => item.id === overId)
  let nextIndex = targetList.length
  if (insertIndex !== -1) nextIndex = insertIndex
  return insertNodeAt(updated, overParentId, nextIndex, removed)
}

type DropRect = {
  readonly top: number
  readonly left: number
  readonly width: number
  readonly height: number
}

/** The rectangles that decide the drop: the dragged one now, the top it left from, the target. */
export type DropGeometry = {
  readonly active: DropRect
  readonly initialTop: number
  readonly over: DropRect
}

/**
 * The drag geometry: the dragged shape (`operation.shape`, with the
 * history) and the target one. `null` without a target or before measuring
 * (_doc-lib/dnd-kit.md#react/hooks/use-drag-operation).
 */
export function dropGeometry(
  event: DragOverEvent | DragEndEvent,
): DropGeometry | null {
  const { shape, target } = event.operation
  const over = target?.shape?.boundingRectangle
  if (!shape || !over) return null
  return {
    active: shape.current.boundingRectangle,
    initialTop: shape.initial.boundingRectangle.top,
    over,
  }
}

/**
 * Where the drag lands on the target. `allowNest: false` (reordering only the menu
 * root) never nests: the middle of the target becomes before/after.
 */
export function getDropMode(
  geometry: DropGeometry | null,
  allowNest = true,
): DropMode {
  if (!geometry) return null
  const { active: activeRect, over: overRect } = geometry

  const activeCenterY = activeRect.top + activeRect.height / 2
  const activeCenterX = activeRect.left + activeRect.width / 2
  const threshold = overRect.height * 0.3

  if (allowNest && activeCenterX > overRect.left + overRect.width * 0.55) {
    return 'nest'
  }
  if (activeCenterY <= overRect.top + threshold) return 'before'
  if (activeCenterY >= overRect.top + overRect.height - threshold) {
    return 'after'
  }
  if (allowNest) return 'nest'

  const overCenterY = overRect.top + overRect.height / 2
  if (activeCenterY < overCenterY) return 'before'
  if (activeCenterY > overCenterY) return 'after'
  // The exact center is what the keyboard produces: `SortableKeyboardPlugin` puts the
  // item on top of the neighbor. Without the direction of movement, Space + arrow
  // up always fell into 'after' and nothing moved.
  if (activeRect.top < geometry.initialTop) return 'before'
  return 'after'
}

/** Dropping inside its own branch (on the target or on its parent) does not count. */
export function isOwnBranchDrop<T extends TreeNodeShape<T>>(
  nodes: Array<T>,
  event: DragOverEvent | DragEndEvent,
): boolean {
  const { source, target } = event.operation
  if (!source || !target) return false
  const activeId = String(source.id)
  const overParentId = dragData(target, 'parentId')
  return (
    isDescendant(nodes, activeId, String(target.id)) ||
    Boolean(overParentId && isDescendant(nodes, activeId, overParentId))
  )
}

/** The target highlighted during the drag: `null` without a target or in its own branch. */
export function getDropTarget<T extends TreeNodeShape<T>>(
  nodes: Array<T>,
  event: DragOverEvent,
  allowNest = true,
): { id: string; mode: DropMode } | null {
  const { target } = event.operation
  if (!target || isOwnBranchDrop(nodes, event)) return null
  return {
    id: String(target.id),
    mode: getDropMode(dropGeometry(event), allowNest),
  }
}

/**
 * The drop on a tree node, in the `moveNode` format: `null` when it was
 * canceled, fell outside or on the node itself. `parentId` comes in each
 * node's `data` (`useSortable`).
 */
export function treeDrop(
  event: DragEndEvent,
  allowNest = true,
): Parameters<typeof moveNode>[1] | null {
  if (event.canceled) return null
  const { source, target } = event.operation
  if (!source || !target || source.id === target.id) return null
  return {
    activeId: String(source.id),
    overId: String(target.id),
    activeParentId: dragData(source, 'parentId') ?? null,
    overParentId: dragData(target, 'parentId') ?? null,
    mode: getDropMode(dropGeometry(event), allowNest),
  }
}

/**
 * The plugins of the tree node `useSortable`: only `SortableKeyboardPlugin`
 * (arrow jumps to the neighbor). Without `OptimisticSortingPlugin`, the DOM is not
 * reordered while dragging, and before/after/inside comes from the geometry
 * (`getDropMode`), with the highlight drawn on the target
 * (_doc-lib/dnd-kit.md#react/hooks/use-sortable).
 */
export const TREE_SORTABLE_PLUGINS = [SortableKeyboardPlugin]

/** The `group` of the root nodes, which have no parent: each sibling list is a group. */
export const TREE_ROOT = 'tree-root'

/**
 * The node collision: the closest center, as before. A node with children
 * contains the children, and the default (pointer inside) tied parent and child
 * (_doc-lib/dnd-kit.md#react/guides/collision-detection).
 */
export const TREE_COLLISION = closestCenter
