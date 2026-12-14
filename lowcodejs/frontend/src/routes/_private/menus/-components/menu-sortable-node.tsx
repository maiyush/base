import { useSortable } from '@dnd-kit/react/sortable'
import {
  DotsSixVerticalIcon,
  FolderIcon,
  TableIcon,
} from '@phosphor-icons/react'
import React from 'react'

import { MoveButtons } from '#/components/common/move-buttons'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { MENU_TYPE_LABELS } from '#/lib/menu/menu'
import {
  DROP_ICON,
  TREE_COLLISION,
  TREE_ROOT,
  TREE_SORTABLE_PLUGINS,
} from '#/lib/tree-nodes'
import type { DropMode } from '#/lib/tree-nodes'
import { m } from '#/paraglide/messages.js'

import type { MenuTreeNode } from './menu-tree'

const DROP_LABEL: Record<NonNullable<DropMode>, () => string> = {
  before: m.kit_tree_drop_before,
  after: m.kit_tree_drop_after,
  nest: m.menus_drop_inside,
}

type SortableMenuNodeProps = {
  readonly node: MenuTreeNode
  /** Position among the siblings: the keyboard jumps through its order. */
  readonly index: number
  /** How many siblings: the "move" button at the end is disabled. */
  readonly count: number
  /** "Move" by click among the siblings, the alternative to dragging. */
  readonly onMove: (step: -1 | 1) => void
  readonly level: number
  readonly parentId: string | null
  readonly dropMode: DropMode
  readonly children?: React.ReactNode
}

export function SortableMenuNode({
  node,
  index,
  count,
  onMove,
  level,
  parentId,
  dropMode,
  children,
}: SortableMenuNodeProps): React.JSX.Element {
  const { ref, handleRef, isDragSource } = useSortable({
    id: node.menu._id,
    index,
    group: parentId ?? TREE_ROOT,
    data: { parentId, label: node.menu.name },
    plugins: TREE_SORTABLE_PLUGINS,
    collisionDetector: TREE_COLLISION,
  })

  const DropIcon = DROP_ICON[dropMode ?? 'nest']

  return (
    <div className="flex flex-col gap-1">
      <div
        ref={ref}
        style={{ marginLeft: `${level * 24}px` }}
        data-drop={dropMode ?? undefined}
        data-dragging={isDragSource || undefined}
        className="relative flex min-h-11 items-center gap-2 rounded-md border bg-background px-2 text-sm transition-colors data-dragging:opacity-55 data-[drop=nest]:border-primary/50 data-[drop=nest]:bg-primary/5 data-[drop=before]:border-t-2 data-[drop=before]:border-t-primary data-[drop=after]:border-b-2 data-[drop=after]:border-b-primary"
      >
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          className="cursor-grab text-muted-foreground active:cursor-grabbing"
          aria-label={m.menus_menu_sortable_node_drag({ name: node.menu.name })}
          ref={handleRef}
        >
          <DotsSixVerticalIcon />
        </Button>
        <MoveButtons
          item={node.menu.name}
          index={index}
          count={count}
          onMove={onMove}
        />
        <span className="inline-flex size-7 items-center justify-center rounded bg-muted text-muted-foreground">
          {node.children.length > 0 && <FolderIcon className="size-4" />}
          {node.children.length === 0 && <TableIcon className="size-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{node.menu.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {node.menu.slug}
          </p>
        </div>
        <Badge variant="secondary">{MENU_TYPE_LABELS[node.menu.type]()}</Badge>
        {dropMode && (
          <span className="pointer-events-none absolute right-2 top-1/2 inline-flex -translate-y-1/2 items-center gap-1 rounded bg-background/90 px-2 py-1 text-xs text-primary shadow-sm">
            <DropIcon className="size-3" />
            {DROP_LABEL[dropMode ?? 'nest']()}
          </span>
        )}
      </div>
      {children}
    </div>
  )
}

export function DragPreview({
  node,
}: {
  readonly node: MenuTreeNode
}): React.JSX.Element {
  return (
    <div className="flex min-h-11 min-w-72 cursor-grabbing items-center gap-2 rounded-md border bg-background px-2 text-sm shadow-lg">
      <DotsSixVerticalIcon className="size-4 text-muted-foreground" />
      <span className="truncate font-medium">{node.menu.name}</span>
    </div>
  )
}
