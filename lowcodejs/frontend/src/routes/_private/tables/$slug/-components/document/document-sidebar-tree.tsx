import { useSortable } from '@dnd-kit/react/sortable'
import {
  CaretDownIcon,
  CaretRightIcon,
  DotsSixVerticalIcon,
  DotsThreeVerticalIcon,
  FilePlusIcon,
  FlowArrowIcon,
  FolderIcon,
  FolderPlusIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import { Link, getRouteApi } from '@tanstack/react-router'
import React, { useRef } from 'react'

import { MoveButtons } from '#/components/common/move-buttons'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { Input } from '#/components/ui/input'
import { useFocusOnMount } from '#/hooks/use-focus-on-mount'
import { cn } from '#/lib/cn'
import type { CatNode } from '#/lib/document-helpers'
import type { DropMode } from '#/lib/tree-nodes'
import {
  TREE_COLLISION,
  TREE_ROOT,
  TREE_SORTABLE_PLUGINS,
} from '#/lib/tree-nodes'
import { m } from '#/paraglide/messages.js'

import { TOUCH_TARGET } from './document-sidebar-helpers'
import type { DocumentTreeEditing } from './document-sidebar-tree-context'
import {
  DocumentSidebarTreeContext,
  DocumentSidebarTreeNodeContext,
  useDocumentSidebarTreeContext,
  useDocumentSidebarTreeNode,
} from './document-sidebar-tree-context'

const route = getRouteApi('/_private/tables/$slug/')

// Drag, add and the menu: icons that only show on node hover/focus
// on desktop, with the touch target grown on the phone.
const HOVER_ICON_BUTTON = cn(
  'size-auto p-0.5 rounded hover:bg-background/60 md:opacity-0 transition-opacity md:group-hover:opacity-100 md:group-focus-within:opacity-100',
  TOUCH_TARGET,
)

/**
 * The document sections tree, in parts (frontend.md §6.1). The root keeps
 * selection, opening, rename and the drag target in the context, and the list
 * (`DocumentSidebarTreeNodes`) goes down recursively without passing anything by prop.
 *
 * The actions of each node (drag, add, menu) are **parts** the screen
 * mounts once in `nodeActions` and the tree repeats per node: whoever does not manage the
 * category simply does not mount them, with no boolean show prop.
 */
export function DocumentSidebarTree({
  selectedId,
  onSelect,
  openMap,
  onToggle,
  editing,
  dragOver,
  nodeActions,
  children,
}: {
  readonly selectedId: string | null
  readonly onSelect: (id: string) => void
  readonly openMap: Record<string, boolean>
  readonly onToggle: (id: string) => void
  readonly editing: DocumentTreeEditing
  readonly dragOver: { readonly id: string | null; readonly mode: DropMode }
  readonly nodeActions?: React.ReactNode
  /** The node list (`DocumentSidebarTreeNodes`). */
  readonly children: React.ReactNode
}): React.JSX.Element {
  const clickTimerRef = useRef<number | null>(null)

  const clearClickTimer = (): void => {
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current)
      clickTimerRef.current = null
    }
  }

  // The single click waits for the double one: without the delay, the rename double click
  // selected (and navigated) before entering edit mode.
  const select = (id: string): void => {
    if (editing.nodeId) return
    clearClickTimer()
    clickTimerRef.current = window.setTimeout(() => {
      onSelect(id)
    }, 250)
  }

  const startEdit = (nodeId: string, label: string): void => {
    if (!editing.onStart) return
    clearClickTimer()
    editing.onStart(nodeId, label)
  }

  const value = {
    selectedId,
    select,
    startEdit,
    openMap,
    onToggle,
    editing,
    dragOver,
    nodeActions,
  }

  return (
    <DocumentSidebarTreeContext value={value}>
      {children}
    </DocumentSidebarTreeContext>
  )
}

/** A sortable list of sibling nodes; the open children go down recursively. */
export function DocumentSidebarTreeNodes({
  nodes,
  level = 0,
  parentId = null,
}: {
  readonly nodes: ReadonlyArray<CatNode>
  readonly level?: number
  readonly parentId?: string | null
}): React.JSX.Element {
  const { openMap } = useDocumentSidebarTreeContext('DocumentSidebarTreeNodes')

  return (
    <div
      data-slot="document-sidebar-tree"
      className="flex flex-col gap-1"
    >
      {nodes.map((node, index) => {
        const children = node.children ?? []
        const hasChildren = children.length > 0
        let isOpen = false
        if (hasChildren) isOpen = !!openMap[node.id]
        return (
          <DocumentSidebarTreeNode
            key={node.id}
            node={node}
            index={index}
            count={nodes.length}
            level={level}
            parentId={parentId}
            isOpen={isOpen}
          >
            {hasChildren && isOpen && (
              <div className="mt-1">
                <DocumentSidebarTreeNodes
                  nodes={children}
                  level={level + 1}
                  parentId={node.id}
                />
              </div>
            )}
          </DocumentSidebarTreeNode>
        )
      })}
    </div>
  )
}

function DocumentSidebarTreeNode({
  node,
  index,
  count,
  level,
  parentId,
  isOpen,
  children,
}: {
  readonly node: CatNode
  /** Position among the siblings: the keyboard jumps through its order. */
  readonly index: number
  /** How many siblings: the "move" button at the end is disabled. */
  readonly count: number
  readonly level: number
  readonly parentId: string | null
  readonly isOpen: boolean
  readonly children?: React.ReactNode
}): React.JSX.Element {
  const focusOnMount = useFocusOnMount<HTMLInputElement>()
  const {
    selectedId,
    select,
    startEdit,
    onToggle,
    editing,
    dragOver,
    nodeActions,
  } = useDocumentSidebarTreeContext('DocumentSidebarTreeNode')
  const hasChildren = !!node.children?.length
  const isEditing = editing.nodeId === node.id
  // Without the actions mounted (whoever does not manage the category) there is no handle: the node is
  // only a target. With the whole `ref`, `Accessibility` would make the row the drag
  // button (`role`, `tabindex`), even with no way to drag.
  const canDrag = Boolean(nodeActions)
  const { ref, targetRef, handleRef, isDragSource } = useSortable({
    id: node.id,
    index,
    group: parentId ?? TREE_ROOT,
    data: { parentId, label: node.label },
    disabled: !canDrag,
    plugins: TREE_SORTABLE_PLUGINS,
    collisionDetector: TREE_COLLISION,
  })
  let rowRef = targetRef
  if (canDrag) rowRef = ref

  let expandAriaLabel: string = m.views_document_tree_expand()
  if (isOpen) {
    expandAriaLabel = m.views_document_tree_collapse()
  }

  const nodeContext = { node, index, count, handleRef }

  return (
    <div data-slot="document-sidebar-tree-node">
      <div
        ref={rowRef}
        data-drop-mode={(dragOver.id === node.id && dragOver.mode) || undefined}
        data-dragging={isDragSource || undefined}
        className={cn(
          'w-full rounded-md px-2 py-1.5 text-sm transition data-dragging:opacity-60',
          'group flex items-center gap-2',
          // The state comes from the selection button `aria-current` (below).
          'has-[[aria-current=true]]:bg-muted has-[[aria-current=true]]:font-medium not-has-[[aria-current=true]]:hover:bg-muted/60',
          'data-[drop-mode=nest]:bg-primary/10 data-[drop-mode=nest]:ring-1 data-[drop-mode=nest]:ring-primary/30',
          'data-[drop-mode=before]:border-t-2 data-[drop-mode=before]:border-primary/60',
          'data-[drop-mode=after]:border-b-2 data-[drop-mode=after]:border-primary/60',
        )}
        style={{ paddingLeft: 8 + level * 12 }}
      >
        {hasChildren && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-expanded={isOpen}
            onClick={() => onToggle(node.id)}
            className={cn(
              'size-auto p-0.5 rounded hover:bg-background/60 cursor-pointer',
              TOUCH_TARGET,
            )}
            aria-label={expandAriaLabel}
          >
            {isOpen && <CaretDownIcon className="opacity-70" />}
            {!isOpen && <CaretRightIcon className="opacity-70" />}
          </Button>
        )}
        {!hasChildren && <span className="w-5.5" />}

        {hasChildren && <FolderIcon className="size-4 opacity-70" />}
        {!hasChildren && <FlowArrowIcon className="size-4 opacity-70" />}

        {isEditing && (
          <Input
            value={editing.label}
            aria-label={m.views_document_sidebar_tree_section_name()}
            onChange={(event) => editing.onLabelChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                editing.onSave()
              }
              if (event.key === 'Escape') {
                event.preventDefault()
                editing.onCancel()
              }
            }}
            onBlur={() => editing.onSave()}
            className="h-7 flex-1"
            ref={focusOnMount}
          />
        )}
        {!isEditing && (
          <Button
            type="button"
            variant="ghost"
            aria-current={selectedId === node.id || undefined}
            onClick={() => select(node.id)}
            onDoubleClick={() => startEdit(node.id, node.label)}
            className={cn(
              'h-auto min-w-0 flex-1 justify-start rounded-sm p-0 text-left font-normal hover:bg-transparent aria-[current=true]:font-medium cursor-pointer',
              TOUCH_TARGET,
            )}
            title={node.label}
          >
            <span className="truncate">{node.label}</span>
          </Button>
        )}

        <DocumentSidebarTreeNodeContext value={nodeContext}>
          {nodeActions}
        </DocumentSidebarTreeNodeContext>
      </div>
      {children}
    </div>
  )
}

/** The buttons that move the node one position among the siblings. */
export function DocumentSidebarTreeMove({
  onMove,
}: {
  /** "Move" by click among the siblings, the single-pointer alternative to dragging. */
  readonly onMove: (nodeId: string, step: -1 | 1) => void
}): React.JSX.Element {
  const { node, index, count } = useDocumentSidebarTreeNode(
    'DocumentSidebarTreeMove',
  )

  return (
    <MoveButtons
      item={node.label}
      index={index}
      count={count}
      onMove={(step) => onMove(node.id, step)}
      className="md:opacity-0 transition-opacity md:group-hover:opacity-100 md:group-focus-within:opacity-100"
    />
  )
}

/** The node drag handle. */
export function DocumentSidebarTreeDragHandle(): React.JSX.Element {
  const { node, handleRef } = useDocumentSidebarTreeNode(
    'DocumentSidebarTreeDragHandle',
  )

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className={cn(HOVER_ICON_BUTTON, 'cursor-grab active:cursor-grabbing')}
      aria-label={m.views_document_sidebar_tree_drag({ label: node.label })}
      ref={handleRef}
      onClick={(event) => event.stopPropagation()}
    >
      <DotsSixVerticalIcon className="opacity-70" />
    </Button>
  )
}

/** The node "+": creates a child section of it. */
export function DocumentSidebarTreeAddChild({
  onAdd,
}: {
  readonly onAdd: (parentId: string) => void
}): React.JSX.Element {
  const { node } = useDocumentSidebarTreeNode('DocumentSidebarTreeAddChild')

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className={cn(HOVER_ICON_BUTTON, 'cursor-pointer')}
      aria-label={m.views_document_sidebar_tree_add_sub_item()}
      onClick={(event) => {
        event.stopPropagation()
        onAdd(node.id)
      }}
    >
      <PlusIcon className="opacity-70" />
    </Button>
  )
}

/** The node "..." menu; the items are the `DocumentSidebarTreeMenu*` parts. */
export function DocumentSidebarTreeMenu({
  children,
}: {
  readonly children: React.ReactNode
}): React.JSX.Element {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className={cn(
              HOVER_ICON_BUTTON,
              'cursor-pointer md:data-[popup-open]:opacity-100',
            )}
          />
        }
        aria-label={m.views_document_sidebar_tree_section_actions()}
        onClick={(event) => event.stopPropagation()}
      >
        <DotsThreeVerticalIcon className="opacity-70" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function DocumentSidebarTreeMenuRename(): React.JSX.Element {
  const { node } = useDocumentSidebarTreeNode('DocumentSidebarTreeMenuRename')
  const { startEdit } = useDocumentSidebarTreeContext(
    'DocumentSidebarTreeMenuRename',
  )

  return (
    <DropdownMenuItem onClick={() => startEdit(node.id, node.label)}>
      <PencilIcon
        data-icon="inline-start"
        className="opacity-70"
      />
      <span>{m.views_document_sidebar_tree_rename()}</span>
    </DropdownMenuItem>
  )
}

export function DocumentSidebarTreeMenuAddChild({
  onAdd,
}: {
  readonly onAdd: (parentId: string) => void
}): React.JSX.Element {
  const { node } = useDocumentSidebarTreeNode('DocumentSidebarTreeMenuAddChild')

  return (
    <DropdownMenuItem onClick={() => onAdd(node.id)}>
      <FolderPlusIcon
        data-icon="inline-start"
        className="opacity-70"
      />
      <span>{m.views_document_sidebar_tree_create_subsection()}</span>
    </DropdownMenuItem>
  )
}

/** Opens the record form with the node category already picked. */
export function DocumentSidebarTreeMenuCreateArticle({
  onCreate,
}: {
  readonly onCreate: (categoryId: string) => void
}): React.JSX.Element {
  const { node } = useDocumentSidebarTreeNode(
    'DocumentSidebarTreeMenuCreateArticle',
  )
  const { slug } = route.useParams()

  return (
    <DropdownMenuItem
      render={
        <Link
          to="/tables/$slug/row/new"
          params={{ slug }}
          search={{ category: node.id }}
        />
      }
      onClick={() => onCreate(node.id)}
    >
      <FilePlusIcon
        data-icon="inline-start"
        className="opacity-70"
      />
      <span>{m.views_document_sidebar_tree_create_article()}</span>
    </DropdownMenuItem>
  )
}

export function DocumentSidebarTreeMenuDelete({
  onDelete,
}: {
  readonly onDelete: (id: string, label: string) => void
}): React.JSX.Element {
  const { node } = useDocumentSidebarTreeNode('DocumentSidebarTreeMenuDelete')

  return (
    <DropdownMenuItem
      variant="destructive"
      onClick={() => onDelete(node.id, node.label)}
    >
      <TrashIcon data-icon="inline-start" />
      <span>{m.common_delete()}</span>
    </DropdownMenuItem>
  )
}
