import { DragDropProvider, DragOverlay } from '@dnd-kit/react'
import type {
  DragEndEvent,
  DragOverEvent,
  DragStartEvent,
} from '@dnd-kit/react'
import { useQuery } from '@tanstack/react-query'
import { createIsomorphicFn } from '@tanstack/react-start'
import React from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#/components/ui/dialog'
import { Empty, EmptyHeader, EmptyTitle } from '#/components/ui/empty'
import { Spinner } from '#/components/ui/spinner'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useMenuReorderMutation } from '#/integrations/tanstack-query/mutations/menu'
import { menusAllQueryOptions } from '#/integrations/tanstack-query/queries/menu'
import { DND_PLUGINS, dndSensors } from '#/lib/dnd'
import { handleApiError } from '#/lib/handle-api-error'
import type { DropMode } from '#/lib/tree-nodes'
import {
  findNodeAndRemove,
  findNodeById,
  getDropTarget,
  insertNodeAt,
  isOwnBranchDrop,
  moveNodeByStep,
  treeDrop,
} from '#/lib/tree-nodes'
import { m } from '#/paraglide/messages.js'

import { DragPreview, SortableMenuNode } from './menu-sortable-node'
import { buildTree, findParentIdByNodeId, flattenPayload } from './menu-tree'
import type { MenuTreeNode, ReorderScope } from './menu-tree'

type MenuReorderDialogProps = React.ComponentProps<typeof DialogTrigger>

// At module level: a new function on every render would reconfigure the sensors.
const MENU_DRAG_SENSORS = dndSensors(5)

/** The `document` exists: the drag overlay goes through a portal to `body`. */
const canUseDocument = createIsomorphicFn()
  .client((): boolean => true)
  .server((): boolean => false)

export function MenuReorderDialog({
  ref,
  ...rest
}: MenuReorderDialogProps): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()

  return (
    // No closing on outside click: the `DragOverlay` lives in `<body>`, outside the
    // popup, and the end of the drag armed the "outside click" — the next click,
    // even on "Restaurar", closed the dialog and lost the order. There is unsaved
    // order here; it closes with Cancel or Esc.
    <Dialog disablePointerDismissal>
      <DialogTrigger
        {...rest}
        ref={ref}
      />
      <DialogContent className="sm:max-w-4xl">
        <MenuReorderContent
          close={close}
          closeRef={closeRef}
        />
      </DialogContent>
    </Dialog>
  )
}

function MenuReorderContent({
  close,
  closeRef,
}: {
  readonly close: () => void
  readonly closeRef: React.RefObject<HTMLButtonElement | null>
}): React.JSX.Element {
  const { data: menus, status } = useQuery(menusAllQueryOptions())
  const [scope, setScope] = React.useState<ReorderScope>('root')
  const [tree, setTree] = React.useState<Array<MenuTreeNode>>([])
  const [activeId, setActiveId] = React.useState<string | null>(null)
  const [dragOverId, setDragOverId] = React.useState<string | null>(null)
  const [dragOverMode, setDragOverMode] = React.useState<DropMode>(null)

  // The order draft is reborn when the server list changes: reset
  // during render, comparing with the list already seen, not an effect mirroring the
  // query (frontend.md §2).
  const [seenMenus, setSeenMenus] = React.useState<typeof menus>(undefined)
  if (menus !== seenMenus) {
    setSeenMenus(menus)
    if (menus) setTree(buildTree(menus))
  }

  const reorder = useMenuReorderMutation({
    async onSuccess(_data, _variables, _onMutateResult, { client }) {
      await invalidateResources(client, [['menus']])
      toast.success(m.menus_reorder_dialog_order_saved(), {
        description: m.menus_reorder_dialog_menu_order_updated(),
      })
      close()
    },
    onError(error) {
      handleApiError(error, {
        context: m.feedback_reorder_dialog_error_sorting_menus(),
      })
    },
  })

  const resetDrag = (): void => {
    setActiveId(null)
    setDragOverId(null)
    setDragOverMode(null)
  }

  const handleDragStart = (event: DragStartEvent): void => {
    const { source } = event.operation
    if (source) setActiveId(String(source.id))
  }

  const handleDragOver = (event: DragOverEvent): void => {
    const target = getDropTarget(tree, event, scope === 'all')
    setDragOverId(target?.id ?? null)
    setDragOverMode(target?.mode ?? null)
  }

  // Canceled (Esc) also gets here, with `canceled`: `treeDrop` discards it.
  const handleDragEnd = (event: DragEndEvent): void => {
    resetDrag()

    const drop = treeDrop(event, scope === 'all')
    if (!drop || isOwnBranchDrop(tree, event)) return

    const { activeId: activeIdValue, overId, overParentId } = drop
    const mode = drop.mode ?? 'after'

    const { updated, removed } = findNodeAndRemove(tree, activeIdValue)
    if (!removed) return

    if (mode === 'nest') {
      const target = findNodeById(updated, overId)
      const childIndex = target?.children.length ?? 0
      setTree(insertNodeAt(updated, overId, childIndex, removed))
      return
    }

    const nextParentId = findParentIdByNodeId(updated, overId) ?? overParentId
    let targetList = updated
    if (nextParentId !== null) {
      targetList = findNodeById(updated, nextParentId)?.children ?? []
    }
    const overIndex = targetList.findIndex((node) => node.menu._id === overId)
    let insertIndex = targetList.length
    if (overIndex !== -1) {
      insertIndex = overIndex
      if (mode === 'after') insertIndex = overIndex + 1
    }

    setTree(insertNodeAt(updated, nextParentId, insertIndex, removed))
  }

  let activeNode = null
  if (activeId) activeNode = findNodeById(tree, activeId)
  const isLoading = status === 'pending'
  const canRenderOverlay = canUseDocument()

  const renderNodes = (
    nodes: Array<MenuTreeNode>,
    level: number,
    parentId: string | null,
  ): React.ReactNode => (
    <React.Fragment>
      {nodes.map((node, index) => {
        let nodeDropMode: DropMode = null
        if (dragOverId === node.menu._id) nodeDropMode = dragOverMode

        return (
          <SortableMenuNode
            key={node.menu._id}
            node={node}
            index={index}
            count={nodes.length}
            onMove={(step) => {
              const next = moveNodeByStep(tree, node.menu._id, step)
              if (next) setTree(next)
            }}
            level={level}
            parentId={parentId}
            dropMode={nodeDropMode}
          >
            {node.children.length > 0 &&
              renderNodes(node.children, level + 1, node.menu._id)}
          </SortableMenuNode>
        )
      })}
    </React.Fragment>
  )

  return (
    <React.Fragment>
      <DialogHeader>
        <DialogTitle>{m.menus_reorder_dialog_sort_sidebar()}</DialogTitle>
        <DialogDescription>
          {m.menus_reorder_dialog_drag_reorder()}
        </DialogDescription>
      </DialogHeader>

      {/* The filter decides what the list shows: it sits above it, not in the
          footer with the actions that save. */}
      <div className="flex items-center gap-2">
        <span
          id="menu-reorder-scope-label"
          className="text-sm text-muted-foreground"
        >
          {m.menus_reorder_dialog_show()}
        </span>
        <ToggleGroup
          variant="outline"
          size="sm"
          aria-labelledby="menu-reorder-scope-label"
          value={[scope]}
          onValueChange={(value): void => {
            const [next] = value
            // Clicking the already active item returns empty: the filter stays as it is.
            if (next === 'root' || next === 'all') setScope(next)
          }}
          disabled={reorder.isPending}
        >
          <ToggleGroupItem value="root">
            {m.menus_reorder_dialog_root()}
          </ToggleGroupItem>
          <ToggleGroupItem value="all">
            {m.menus_reorder_dialog_all()}
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      <div className="max-h-[65vh] overflow-auto rounded-md border bg-muted/20 p-2">
        {isLoading && (
          <div className="flex min-h-48 items-center justify-center">
            <Spinner className="size-6 text-muted-foreground" />
          </div>
        )}

        {!isLoading && tree.length === 0 && (
          <Empty className="min-h-48">
            <EmptyHeader>
              <EmptyTitle>
                {m.menus_reorder_dialog_no_menu_found_create_menu()}
              </EmptyTitle>
            </EmptyHeader>
          </Empty>
        )}

        {!isLoading && tree.length > 0 && (
          <DragDropProvider
            plugins={DND_PLUGINS}
            sensors={MENU_DRAG_SENSORS}
            onDragStart={handleDragStart}
            onDragOver={handleDragOver}
            onDragEnd={handleDragEnd}
          >
            <div className="flex flex-col gap-1">
              {scope === 'root' &&
                renderNodes(
                  tree.map((node) => ({ ...node, children: [] })),
                  0,
                  null,
                )}
              {scope !== 'root' && renderNodes(tree, 0, null)}
            </div>
            {canRenderOverlay &&
              createPortal(
                <DragOverlay>
                  {activeNode && <DragPreview node={activeNode} />}
                </DragOverlay>,
                document.body,
              )}
          </DragDropProvider>
        )}
      </div>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            if (menus) setTree(buildTree(menus))
          }}
          disabled={reorder.isPending || isLoading}
        >
          {m.common_restore()}
        </Button>
        <DialogClose
          render={
            <Button
              ref={closeRef}
              type="button"
              variant="outline"
            />
          }
        >
          {m.common_cancel()}
        </DialogClose>
        <Button
          type="button"
          onClick={() => reorder.mutate({ items: flattenPayload(tree, scope) })}
          disabled={reorder.isPending || isLoading || tree.length === 0}
        >
          {reorder.isPending && <Spinner data-icon="inline-start" />}
          <span>{m.menus_reorder_dialog_save_order()}</span>
        </Button>
      </DialogFooter>
    </React.Fragment>
  )
}
