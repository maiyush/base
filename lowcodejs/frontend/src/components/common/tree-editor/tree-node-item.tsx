import {
  DotsSixVerticalIcon,
  FlowArrowIcon,
  FolderIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import React from 'react'

import { Button } from '#/components/ui/button'
import { cn } from '#/lib/cn'
import { DROP_ICON } from '#/lib/tree-nodes'
import type { DropMode, TreeNode } from '#/lib/tree-nodes'
import { m } from '#/paraglide/messages.js'

import { InlineEditForm } from './inline-editor-form'

/** The drop target drawn on the node: `DropMode` without `null`. */
type DropTarget = NonNullable<DropMode>

const DROP_LABEL: Record<DropTarget, () => string> = {
  before: m.kit_tree_drop_before,
  after: m.kit_tree_drop_after,
  nest: m.kit_tree_drop_nest,
}

type TreeNodeItemProps = {
  readonly node: TreeNode
  readonly level: number
  readonly isSelected: boolean
  readonly isEditing: boolean
  readonly dragMode?: boolean
  readonly dropMode?: DropMode
  readonly onSelect: () => void
  readonly onEdit: () => void
  readonly onAddChild: () => void
  readonly onDelete: () => void
  readonly onSaveEdit: (label: string) => void
  readonly onCancelEdit: () => void
  readonly children?: React.ReactNode
  /** O `ref` do no ordenavel (`useSortable`). */
  readonly nodeRef?: (element: Element | null) => void
  /** The drag handle: only it starts the drag, and the keyboard activates on it. */
  readonly handleRef?: (element: Element | null) => void
  /** Click "move", drawn beside the handle in drag mode. */
  readonly moveButtons?: React.ReactNode
  readonly isDragging?: boolean
}

export const TreeNodeItem: React.FC<TreeNodeItemProps> = ({
  node,
  level,
  isSelected,
  isEditing,
  dragMode = false,
  dropMode = null,
  onSelect,
  onEdit,
  onAddChild,
  onDelete,
  onSaveEdit,
  onCancelEdit,
  children,
  nodeRef,
  handleRef,
  moveButtons,
  isDragging,
}) => {
  const handleNodeClick = (e: React.MouseEvent): void => {
    e.stopPropagation()
    if (dragMode) return
    onSelect()
  }

  const handleKeyDown = (e: React.KeyboardEvent): void => {
    if (dragMode) return
    // Keys coming from inner controls (inline edit input, action buttons)
    // belong to them: without this space does not type and Enter does not trigger.
    if (e.target !== e.currentTarget) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onSelect()
    }
  }

  let dataDragging: '' | undefined = undefined
  if (isDragging) {
    dataDragging = ''
  }

  const groupId = React.useId()
  const hasChildren = Boolean(children)

  let nodeIcon = <FlowArrowIcon className="size-4" />
  if (node.children?.length) {
    nodeIcon = <FolderIcon className="size-4" />
  }

  let DropIcon = DROP_ICON.nest
  let dropLabel = DROP_LABEL.after()
  if (dropMode) {
    DropIcon = DROP_ICON[dropMode]
    dropLabel = DROP_LABEL[dropMode]()
  }

  return (
    <div
      ref={nodeRef}
      data-dragging={dataDragging}
      className="w-full data-dragging:opacity-60"
    >
      <div
        data-slot="tree-node-item"
        data-testid="tree-node-item"
        className={cn(
          'relative flex items-center gap-2 p-2 rounded-sm transition-colors cursor-pointer group',
          'hover:bg-accent text-sm',
          'aria-selected:bg-accent aria-selected:text-accent-foreground',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          'data-drag-mode:cursor-grab data-drag-mode:active:cursor-grabbing',
          'data-[drop=nest]:bg-primary/10 data-[drop=nest]:ring-1 data-[drop=nest]:ring-primary/30',
          'data-[drop=before]:border-t-2 data-[drop=before]:border-primary/60',
          'data-[drop=after]:border-b-2 data-[drop=after]:border-primary/60',
        )}
        data-drag-mode={dragMode || undefined}
        data-drop={dropMode || undefined}
        style={{ paddingLeft: `${level * 16}px` }}
        onClick={handleNodeClick}
        onKeyDown={handleKeyDown}
        tabIndex={0}
        role="treeitem"
        aria-level={level + 1}
        aria-selected={isSelected}
        aria-expanded={hasChildren || undefined}
        aria-owns={(hasChildren && groupId) || undefined}
        aria-label={node.label}
      >
        {isEditing && (
          <InlineEditForm
            initialValue={node.label}
            onSave={onSaveEdit}
            onCancel={onCancelEdit}
          />
        )}
        {!isEditing && (
          <>
            {dragMode && (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="size-8 sm:size-5 cursor-grab active:cursor-grabbing"
                aria-label={m.kit_tree_node_item_drag({ label: node.label })}
                onClick={(e) => e.stopPropagation()}
                ref={handleRef}
              >
                <DotsSixVerticalIcon />
              </Button>
            )}
            {dragMode && moveButtons}
            {!dragMode && (
              <span className="inline-flex size-5 items-center justify-center opacity-70">
                {nodeIcon}
              </span>
            )}
            {dragMode && dropMode && (
              <>
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-meta uppercase tracking-wide text-primary flex items-center gap-1">
                  <DropIcon className="size-3" />
                  {dropLabel}
                </span>
                <span
                  data-drop={dropMode}
                  className={cn(
                    'pointer-events-none absolute right-1 top-1 bottom-1 w-9/20 rounded-sm border border-dashed border-muted-foreground/40',
                    'data-[drop=nest]:border-success/70 data-[drop=nest]:bg-success/10',
                    'data-[drop=before]:border-primary/60 data-[drop=before]:bg-primary/5',
                    'data-[drop=after]:border-primary/60 data-[drop=after]:bg-primary/5',
                  )}
                />
                {dropMode === 'nest' && (
                  <span className="pointer-events-none absolute left-2 right-2 top-0.5 h-0.5 bg-success/60" />
                )}
                {dropMode === 'before' && (
                  <span className="pointer-events-none absolute left-2 right-2 top-0 h-0.5 bg-primary/60" />
                )}
                {dropMode === 'after' && (
                  <span className="pointer-events-none absolute left-2 right-2 bottom-0 h-0.5 bg-primary/60" />
                )}
              </>
            )}
            <span className="flex-1 truncate">{node.label}</span>

            {!dragMode && (
              <div className="flex items-center gap-0.5 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                {isSelected &&
                  [
                    {
                      label: m.kit_tree_edit_item(),
                      testId: 'tree-node-edit-btn',
                      icon: PencilSimpleIcon,
                      action: onEdit,
                    },
                    {
                      label: m.kit_tree_add_child(),
                      testId: undefined,
                      icon: PlusIcon,
                      action: onAddChild,
                    },
                    {
                      label: m.kit_tree_delete_item(),
                      testId: 'tree-node-delete-btn',
                      icon: TrashIcon,
                      action: onDelete,
                    },
                  ].map(({ label, testId, icon: ActionIcon, action }) => (
                    <Button
                      key={label}
                      aria-label={label}
                      data-testid={testId}
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      onClick={(e) => {
                        e.stopPropagation()
                        action()
                      }}
                      className="size-8 sm:size-6"
                    >
                      <ActionIcon />
                    </Button>
                  ))}
              </div>
            )}
          </>
        )}
      </div>

      {hasChildren && (
        <div
          id={groupId}
          role="group"
          className="ml-2"
        >
          {children}
        </div>
      )}
    </div>
  )
}
