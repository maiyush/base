import { CaretDownIcon, CaretRightIcon } from '@phosphor-icons/react'
import React, { useState } from 'react'

import { Checkbox } from '#/components/ui/checkbox'
import { cn } from '#/lib/cn'
import { toggleItem } from '#/lib/selection'
import { findNodeById } from '#/lib/tree-nodes'
import type { TreeNode } from '#/lib/tree-nodes'

type TreeItemProps = {
  readonly node: TreeNode
  readonly level: number
  readonly selectedIds: ReadonlySet<string>
  readonly expandedIds: ReadonlySet<string>
  readonly focusableId: string | undefined
  readonly onToggleExpand: (id: string) => void
  readonly onToggleSelect?: (id: string, node: TreeNode) => void
  /** Multiple selection: each node gets a checkbox, and clicking the row does not select. */
  readonly multiSelect?: boolean
}

/**
 * Moves focus among the visible `treeitem`s of the same tree. DOM order is already
 * the visible order: a child of a collapsed node is not rendered.
 */
function focusSibling(item: HTMLElement, key: string): boolean {
  const tree = item.closest('[role="tree"]')
  if (!tree) return false
  const items = Array.from(
    tree.querySelectorAll<HTMLElement>('[role="treeitem"]'),
  )
  const index = items.indexOf(item)
  const targets: Record<string, HTMLElement | undefined> = {
    ArrowDown: items[index + 1],
    ArrowUp: items[index - 1],
    Home: items[0],
    End: items[items.length - 1],
  }
  if (!(key in targets)) return false
  targets[key]?.focus()
  return true
}

const TreeItem: React.FC<TreeItemProps> = ({
  node,
  level,
  selectedIds,
  expandedIds,
  focusableId,
  onToggleExpand,
  onToggleSelect,
  multiSelect = false,
}) => {
  const children = node.children ?? []
  const hasChildren = children.length > 0
  const isExpanded = expandedIds.has(node.id)
  const isSelected = selectedIds.has(node.id)
  const isSelectable = node.selectable !== false

  const handleToggleExpand = (): void => {
    if (hasChildren) {
      onToggleExpand(node.id)
    }
  }

  const handleSelect = (): void => {
    if (isSelectable && onToggleSelect) {
      onToggleSelect(node.id, node)
    }
  }

  // Keyboard of the WAI-ARIA `tree` pattern: up/down arrows move between
  // items, right/left open and close the node, Enter/Space select.
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    // A child item's event bubbles through the parent item: only the item itself responds.
    if (event.target !== event.currentTarget) return

    if (focusSibling(event.currentTarget, event.key)) {
      event.preventDefault()
      return
    }

    if (event.key === 'ArrowRight' && hasChildren && !isExpanded) {
      event.preventDefault()
      handleToggleExpand()
      return
    }

    if (event.key === 'ArrowLeft' && hasChildren && isExpanded) {
      event.preventDefault()
      handleToggleExpand()
      return
    }

    if (event.key === 'ArrowLeft' && level > 0) {
      event.preventDefault()
      event.currentTarget.parentElement
        ?.closest<HTMLElement>('[role="treeitem"]')
        ?.focus()
      return
    }

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      handleSelect()
    }
  }

  const itemClasses = cn(
    'flex items-center py-1 px-2 rounded-md cursor-pointer transition-colors',
    // `bg-tree-item-hover`, `bg-tree-item-selected` and
    // `text-tree-item-selected-foreground` do not exist in the theme: hover and
    // selection rendered with no background. The real tokens are the accent ones.
    'hover:bg-accent',
    // Only the direct child of the treeitem: child items are nested in it.
    '[[aria-selected=true]>&]:bg-accent [[aria-selected=true]>&]:font-medium [[aria-selected=true]>&]:text-accent-foreground',
    'data-unselectable:cursor-default data-unselectable:opacity-70',
  )

  let rowClickHandler: (() => void) | undefined
  if (!multiSelect && isSelectable) rowClickHandler = handleSelect

  let tabIndex = -1
  if (focusableId === node.id) tabIndex = 0

  let ariaExpanded: boolean | undefined
  if (hasChildren) ariaExpanded = isExpanded

  let ariaSelected: boolean | undefined
  if (isSelectable) ariaSelected = isSelected

  return (
    // The `treeitem` is the node's only focus point: the arrow and the checkbox are
    // only for the mouse, and the keyboard reaches them through arrows and Enter/Space.
    <div
      role="treeitem"
      tabIndex={tabIndex}
      aria-level={level + 1}
      aria-selected={ariaSelected}
      aria-expanded={ariaExpanded}
      aria-label={node.label}
      className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onKeyDown={handleKeyDown}
    >
      {/* The row is only the presentation of the `treeitem` above, which owns the
          keyboard; its click is the mouse shortcut for the same action. */}
      <div
        role="presentation"
        className={itemClasses}
        data-unselectable={!isSelectable || undefined}
        style={{ paddingLeft: `${level * 1.5 + 0.5}rem` }}
        onClick={rowClickHandler}
      >
        <div
          aria-hidden="true"
          data-leaf={!hasChildren || undefined}
          className="flex items-center justify-center size-4 mr-2 cursor-pointer data-leaf:cursor-default"
          onClick={(event) => {
            event.stopPropagation()
            handleToggleExpand()
          }}
        >
          {hasChildren && isExpanded && <CaretDownIcon className="size-3" />}
          {hasChildren && !isExpanded && <CaretRightIcon className="size-3" />}
          {!hasChildren && <div className="size-3" />}
        </div>

        <div className="flex min-w-0 flex-1 items-center">
          {multiSelect && isSelectable && (
            <Checkbox
              tabIndex={-1}
              aria-hidden="true"
              checked={isSelected}
              onCheckedChange={handleSelect}
              className="mr-2"
              onClick={(e) => e.stopPropagation()}
            />
          )}

          {node.icon && (
            <div className="mr-2 flex size-4 items-center justify-center">
              {node.icon}
            </div>
          )}

          <span className="flex-1 text-sm">{node.label}</span>
        </div>
      </div>

      {hasChildren && isExpanded && (
        <div role="group">
          {children.map((child) => (
            <TreeItem
              key={child.id}
              node={child}
              level={level + 1}
              selectedIds={selectedIds}
              expandedIds={expandedIds}
              focusableId={focusableId}
              onToggleExpand={onToggleExpand}
              onToggleSelect={onToggleSelect}
              multiSelect={multiSelect}
            />
          ))}
        </div>
      )}
    </div>
  )
}

/** The ids of the visible nodes, in screen order. */
function visibleNodeIds(
  nodes: Array<TreeNode>,
  expandedIds: ReadonlySet<string>,
): Array<string> {
  return nodes.flatMap((node) => {
    const ids = [node.id]
    if (node.children && expandedIds.has(node.id)) {
      ids.push(...visibleNodeIds(node.children, expandedIds))
    }
    return ids
  })
}

type TreeListProps = {
  readonly data: Array<TreeNode>
  readonly selectedIds?: ReadonlyArray<string>
  readonly expandedIds?: ReadonlyArray<string>
  readonly onSelectionChange?: (
    selectedIds: Array<string>,
    selectedNodes: Array<TreeNode>,
  ) => void
  readonly onExpandedChange?: (expandedIds: Array<string>) => void
  /** Multiple selection: each node gets a checkbox, and clicking the row does not select. */
  readonly multiSelect?: boolean
  readonly className?: string
  readonly 'aria-label'?: string
}

export const TreeList: React.FC<TreeListProps> = ({
  data,
  selectedIds = [],
  expandedIds = [],
  onSelectionChange,
  onExpandedChange,
  multiSelect = false,
  className,
  'aria-label': ariaLabel,
}) => {
  const [internalSelectedIds, setInternalSelectedIds] = useState<Set<string>>(
    new Set(selectedIds),
  )
  const [internalExpandedIds, setInternalExpandedIds] = useState<Set<string>>(
    new Set(expandedIds),
  )

  // Controlled when the screen passes the list; otherwise, internal state.
  let currentSelectedIds = internalSelectedIds
  if (selectedIds.length > 0) {
    currentSelectedIds = new Set(selectedIds)
  }
  let currentExpandedIds = internalExpandedIds
  if (expandedIds.length > 0) {
    currentExpandedIds = new Set(expandedIds)
  }

  const handleToggleExpand = (id: string): void => {
    const newExpandedIds = new Set(
      toggleItem(Array.from(currentExpandedIds), id),
    )

    setInternalExpandedIds(newExpandedIds)
    onExpandedChange?.(Array.from(newExpandedIds))
  }

  const handleToggleSelect = (id: string): void => {
    let newSelectedIds = new Set([id])
    if (multiSelect) {
      newSelectedIds = new Set(toggleItem(Array.from(currentSelectedIds), id))
    }

    setInternalSelectedIds(newSelectedIds)

    if (onSelectionChange) {
      const selectedNodes = Array.from(newSelectedIds)
        .map((nodeId) => findNodeById(data, nodeId))
        .filter((node): node is TreeNode => node !== null)

      onSelectionChange(Array.from(newSelectedIds), selectedNodes)
    }
  }

  // A single Tab stop for the whole tree (roving tabindex): the first
  // visible selected node, or the first node.
  const visibleIds = visibleNodeIds(data, currentExpandedIds)
  const focusableId =
    visibleIds.find((id) => currentSelectedIds.has(id)) ?? visibleIds[0]

  return (
    <div
      data-slot="tree-list"
      data-testid="tree-list"
      role="tree"
      aria-label={ariaLabel}
      aria-multiselectable={multiSelect}
      className={cn('flex flex-col gap-1', className)}
    >
      {data.map((node) => (
        <TreeItem
          key={node.id}
          node={node}
          level={0}
          selectedIds={currentSelectedIds}
          expandedIds={currentExpandedIds}
          focusableId={focusableId}
          onToggleExpand={handleToggleExpand}
          onToggleSelect={handleToggleSelect}
          multiSelect={multiSelect}
        />
      ))}
    </div>
  )
}
