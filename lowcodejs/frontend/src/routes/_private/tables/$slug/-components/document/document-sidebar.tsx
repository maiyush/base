import { DragDropProvider, useDroppable } from '@dnd-kit/react'
import type {
  DragEndEvent,
  DragOverEvent,
  DragStartEvent,
} from '@dnd-kit/react'
import {
  BookOpenTextIcon,
  DotsSixVerticalIcon,
  GearIcon,
  PlusIcon,
  SidebarIcon,
  SidebarSimpleIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Link, getRouteApi } from '@tanstack/react-router'
import React, { useEffect, useState } from 'react'

import {
  ConfirmDialog,
  ConfirmDialogCancel,
  ConfirmDialogConfirm,
  ConfirmDialogDescription,
  ConfirmDialogFooter,
  ConfirmDialogHeader,
  ConfirmDialogTitle,
  createConfirmHandle,
} from '#/components/common/confirm-dialog'
import type { ConfirmHandle } from '#/components/common/confirm-dialog'
import { Button, buttonVariants } from '#/components/ui/button'
import {
  DropdownMenuGroup,
  DropdownMenuSeparator,
} from '#/components/ui/dropdown-menu'
import { Kbd } from '#/components/ui/kbd'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { useRequestedTarget } from '#/hooks/use-open-on-request'
import { useTablePermission } from '#/hooks/use-table-permission'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  useFieldCategoryCreateMutation,
  useFieldCategoryDeleteMutation,
  useFieldUpdateMutation,
} from '#/integrations/tanstack-query/mutations/field'
import type { FieldUpdateBody } from '#/integrations/tanstack-query/mutations/field'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { cn } from '#/lib/cn'
import { detached } from '#/lib/detached'
import { createDialogHandle } from '#/lib/dialog-handle'
import type { DialogHandle } from '#/lib/dialog-handle'
import { DND_PLUGINS, dndSensors } from '#/lib/dnd'
import type { CatNode } from '#/lib/document-helpers'
import { buildLabelMap, toCategoryTree } from '#/lib/document-helpers'
import { FIELD_TYPE } from '#/lib/entity'
import { handleApiError } from '#/lib/handle-api-error'
import { writeFeedback } from '#/lib/mutation-feedback'
import { isFieldShownInContext } from '#/lib/permission'
import type { DropMode } from '#/lib/tree-nodes'
import {
  TREE_COLLISION,
  findNodeAndRemove,
  findNodeById,
  getDropTarget,
  insertNodeAt,
  moveNode,
  moveNodeByStep,
  treeDrop,
  updateNodeLabel,
} from '#/lib/tree-nodes'
import { m } from '#/paraglide/messages.js'
import type { Merge, WorkspaceFieldShowResponse } from '@lowcodejs/shared'

import { DocumentSidebarAddDialog } from './document-sidebar-add-dialog'
import type { DocumentSidebarAddValues } from './document-sidebar-add-dialog'
import {
  TOUCH_TARGET,
  buildParentMap,
  getAncestors,
} from './document-sidebar-helpers'
import {
  DocumentSidebarTree,
  DocumentSidebarTreeAddChild,
  DocumentSidebarTreeDragHandle,
  DocumentSidebarTreeMenu,
  DocumentSidebarTreeMenuAddChild,
  DocumentSidebarTreeMenuCreateArticle,
  DocumentSidebarTreeMenuDelete,
  DocumentSidebarTreeMenuRename,
  DocumentSidebarTreeMove,
  DocumentSidebarTreeNodes,
} from './document-sidebar-tree'

const route = getRouteApi('/_private/tables/$slug/')

// At module level: a new function on every render would reconfigure the sensors.
const DOCUMENT_TREE_SENSORS = dndSensors(4)

export function DocumentSidebar({
  title = m.kit_document_sidebar_index(),
  nodes,
  selectedId,
  onSelect,
  isOpen,
  onToggle,
  categoryField,
}: {
  readonly title?: string
  readonly nodes: Array<CatNode>
  readonly selectedId: string | null
  readonly onSelect: (id: string | null) => void
  readonly isOpen: boolean
  readonly onToggle: () => void
  readonly categoryField: WorkspaceFieldShowResponse
}): React.JSX.Element {
  // Local copy for the optimistic edit; follows the prop again when it changes
  // (detail refetch), comparing during render instead of in an effect.
  const [treeNodes, setTreeNodes] = useState<Array<CatNode>>(nodes)
  const [seenNodes, setSeenNodes] = useState(nodes)
  if (seenNodes !== nodes) {
    setSeenNodes(nodes)
    setTreeNodes(nodes)
  }
  const parentMap = buildParentMap(treeNodes)
  const labelMap = buildLabelMap(treeNodes)
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({})
  // Parent of the new section and section to delete: a dynamic target, opened through the handle.
  const addRequest = useRequestedTarget<string | null, DialogHandle>(
    createDialogHandle,
  )
  const addParentId = addRequest.target?.item ?? null
  const deleteRequest = useRequestedTarget<
    { id: string; label: string },
    ConfirmHandle
  >(createConfirmHandle)
  const deleteTarget = deleteRequest.target?.item ?? null
  let deleteTitle: string = m.views_document_delete_section()
  if (deleteTarget)
    deleteTitle = m.views_document_delete_section_named({
      label: deleteTarget.label,
    })
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null)
  const [editingLabel, setEditingLabel] = useState('')
  const [dragEnabledId, setDragEnabledId] = useState<string | null>(null)
  const [dragOverId, setDragOverId] = useState<string | null>(null)
  const [dragOverMode, setDragOverMode] = useState<DropMode>(null)
  const rootDropId = 'document-sidebar-root'
  // The root competes for the collision with the nodes by the same criterion (closest
  // center), as when the collision belonged to the whole context.
  const { ref: setRootDropRef, isDropTarget: isOverRoot } = useDroppable({
    id: rootDropId,
    data: { parentId: null, label: m.views_document_root() },
    collisionDetector: TREE_COLLISION,
  })

  const cancelEdit = (): void => {
    setEditingNodeId(null)
    setEditingLabel('')
  }

  useEffect((): void | (() => void) => {
    if (!dragEnabledId) return
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      setDragEnabledId(null)
      cancelEdit()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [dragEnabledId])

  const toggleOpen = (id: string): void => {
    setOpenMap((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  // A section picked from outside the tree opens its branch during render,
  // with no effect ("adjust state when a prop changes",
  // react.dev/learn/you-might-not-need-an-effect). Compares the tree (state),
  // not the map derived from it, which is new on every render without memo.
  const [openedFor, setOpenedFor] = useState<{
    readonly selectedId: typeof selectedId
    readonly treeNodes: typeof treeNodes
  } | null>(null)
  if (
    openedFor === null ||
    openedFor.selectedId !== selectedId ||
    openedFor.treeNodes !== treeNodes
  ) {
    setOpenedFor({ selectedId, treeNodes })
    const ancestors = getAncestors(selectedId ?? '', parentMap)
    if (selectedId && ancestors.length > 0) {
      setOpenMap((prev) => {
        const next = { ...prev }
        for (const a of ancestors) next[a] = true
        next[selectedId] = true
        return next
      })
    }
  }

  const { slug } = route.useParams()
  const table = useQuery(tableQueryOptions(slug))
  const permission = useTablePermission(table.data)

  const canManageCategory =
    permission.can('UPDATE_FIELD') &&
    categoryField._id &&
    categoryField.type === FIELD_TYPE.CATEGORY

  /**
   * The field PUT requires the whole field (`additionalProperties: false` in the
   * validator), so the new tree travels with the rest without changing anything else.
   */
  const categoryFieldBody = (
    category: Array<CatNode>,
  ): Merge<
    FieldUpdateBody,
    { showInForm: boolean; showInDetail: boolean; showInList: boolean }
  > => ({
    name: categoryField.name,
    type: categoryField.type,
    required: categoryField.required,
    multiple: categoryField.multiple,
    showInFilter: categoryField.showInFilter,
    showInForm: isFieldShownInContext(categoryField, 'form'),
    showInDetail: isFieldShownInContext(categoryField, 'detail'),
    showInList: isFieldShownInContext(categoryField, 'list'),
    format: categoryField.format,
    defaultValue: categoryField.defaultValue,
    dropdown: categoryField.dropdown,
    relationship: categoryField.relationship,
    group: null,
    // `children` is optional on the screen tree `CatNode` and required on the
    // `Category` the API receives. `JSON.stringify` hid the difference;
    // the typed payload enforces it, and normalizing here is the right place.
    category: toCategoryTree(category),
    trashed: categoryField.trashed,
    trashedAt: categoryField.trashedAt,
  })

  const detailKey = queryKeys.tables.detail(slug)
  const addCategory = useFieldCategoryCreateMutation(
    writeFeedback(
      detailKey,
      () => [
        m.feedback_document_sidebar_section_created(),
        m.feedback_document_sidebar_section_created_successfully(),
      ],
      m.feedback_document_sidebar_error_creating_section(),
    ),
  )

  async function onAddCategoryValid(
    values: DocumentSidebarAddValues,
  ): Promise<void> {
    if (!canManageCategory) return
    const label = values.label.trim()
    if (!label || addCategory.status === 'pending') return

    await addCategory.mutateAsync({
      slug,
      fieldId: categoryField._id,
      label,
      parentId: addParentId,
    })
  }

  const handleOpenAdd = (parentId: string | null): void => {
    if (!canManageCategory) return
    addRequest.request(parentId)
  }

  const updateCategoryTree = useFieldUpdateMutation({
    async onSuccess(_data, _variables, _onMutateResult, { client }) {
      await invalidateResources(client, [['table', slug]])
    },
    onError(error) {
      handleApiError(error, {
        context: m.feedback_document_sidebar_error_updating_categories(),
      })
    },
  })

  const deleteCategory = useFieldCategoryDeleteMutation(
    writeFeedback(
      detailKey,
      () => [
        m.feedback_document_sidebar_section_deleted(),
        m.feedback_document_sidebar_section_deleted_successfully(),
      ],
      m.feedback_document_sidebar_error_deleting_section(),
    ),
  )

  const handleRequestDelete = (id: string, label: string): void => {
    if (!canManageCategory) return
    deleteRequest.request({ id, label })
  }

  const handleConfirmDelete = async (close: () => void): Promise<void> => {
    if (!deleteTarget) return
    const targetId = deleteTarget.id

    if (selectedId === targetId) onSelect(null)

    const previous = treeNodes
    const { updated, removed } = findNodeAndRemove(treeNodes, targetId)
    if (removed) setTreeNodes(updated)
    close()

    try {
      await deleteCategory.mutateAsync({
        slug,
        fieldId: categoryField._id,
        categoryId: targetId,
      })
    } catch {
      setTreeNodes(previous)
    }
  }

  // Leaves organize mode and inline editing: on navigation (the item
  // `<Link>`), on section switch and on Esc.
  const leaveModes = (): void => {
    setDragEnabledId(null)
    cancelEdit()
  }

  const resetDrag = (): void => {
    setDragEnabledId(null)
    setDragOverId(null)
    setDragOverMode(null)
  }

  const startEdit = (nodeId: string, label: string): void => {
    if (!canManageCategory) return
    setEditingNodeId(nodeId)
    setEditingLabel(label)
  }

  const saveEdit = async (): Promise<void> => {
    if (!editingNodeId) return
    const label = editingLabel.trim()
    if (!label) {
      cancelEdit()
      return
    }

    const currentNode = findNodeById(treeNodes, editingNodeId)
    if (currentNode?.label === label) {
      cancelEdit()
      return
    }

    setEditingNodeId(null)
    setEditingLabel('')
    await persistTree(updateNodeLabel(treeNodes, editingNodeId, label))
  }

  // Optimistic: the tree changes right away and goes back if the PUT fails.
  async function persistTree(next: Array<CatNode>): Promise<void> {
    const previous = treeNodes
    setTreeNodes(next)
    try {
      await updateCategoryTree.mutateAsync({
        slug,
        fieldId: categoryField._id,
        body: categoryFieldBody(next),
      })
    } catch {
      setTreeNodes(previous)
    }
  }

  const handleDragStart = (event: DragStartEvent): void => {
    if (!canManageCategory) return
    const { source } = event.operation
    if (source) setDragEnabledId(String(source.id))
  }

  const handleDragOver = (event: DragOverEvent): void => {
    if (!canManageCategory) return
    let target = getDropTarget(treeNodes, event)
    if (event.operation.target?.id === rootDropId) target = null
    setDragOverId(target?.id ?? null)
    setDragOverMode(target?.mode ?? null)
  }

  // Canceled (Esc) also gets here, with `canceled`: `treeDrop` discards it.
  // "Move" by click among the siblings, the single-pointer alternative to dragging.
  const handleMoveNode = async (
    nodeId: string,
    step: -1 | 1,
  ): Promise<void> => {
    if (!canManageCategory) return
    const next = moveNodeByStep(treeNodes, nodeId, step)
    if (next) await persistTree(next)
  }

  const handleDragEnd = async (event: DragEndEvent): Promise<void> => {
    if (!canManageCategory) return
    resetDrag()
    const drop = treeDrop(event)
    if (!drop) return

    if (drop.overId === rootDropId) {
      if (drop.activeParentId === null) return
      const { updated, removed } = findNodeAndRemove(treeNodes, drop.activeId)
      if (!removed) return
      await persistTree(insertNodeAt(updated, null, updated.length, removed))
      return
    }

    const next = moveNode(treeNodes, drop)
    if (!next || next === treeNodes) return
    await persistTree(next)
  }

  let toggleLabel: string = m.views_document_expand_panel()
  if (isOpen) toggleLabel = m.views_document_collapse_panel()

  let parentLabel: string | null = null
  if (addParentId && labelMap.get(addParentId)) {
    parentLabel = labelMap.get(addParentId) ?? null
  }

  return (
    <div
      data-slot="document-sidebar"
      data-testid="document-sidebar"
      className="relative h-full w-full"
    >
      <aside className="bg-background border-r h-full flex flex-col w-full overflow-hidden">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={toggleLabel}
          aria-expanded={isOpen}
          onClick={onToggle}
          className="size-auto p-2 rounded cursor-pointer absolute top-2 right-1"
        >
          {isOpen && <SidebarSimpleIcon />}
          {!isOpen && <SidebarIcon />}
        </Button>
        {isOpen && (
          <div className="p-3 border-b flex items-center justify-between">
            <div className="text-sm font-medium">{title}</div>
          </div>
        )}

        {isOpen && (
          <div className="p-2 grid content-start gap-2 overflow-auto flex-1 min-h-0 relative">
            {dragEnabledId && (
              <div className="rounded-md border bg-muted/30 px-2 py-1 text-xs text-muted-foreground flex items-center gap-2">
                <DotsSixVerticalIcon className="size-3.5" />
                <span>
                  {m.views_document_sidebar_arrange_mode_drag_icon_press()}{' '}
                  <Kbd>Esc</Kbd> {m.views_document_sidebar_leave()}
                </span>
              </div>
            )}
            <div className="w-full rounded-md px-2 py-1.5 text-sm transition flex items-center gap-2 has-[[aria-current=true]]:bg-muted has-[[aria-current=true]]:font-medium not-has-[[aria-current=true]]:hover:bg-muted/60">
              <div className="flex-1 flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  aria-current={selectedId === null || undefined}
                  onClick={() => {
                    leaveModes()
                    onSelect(null)
                  }}
                  className={cn(
                    'h-auto gap-2 rounded-sm p-0 font-normal hover:bg-transparent aria-[current=true]:font-medium truncate cursor-pointer',
                    TOUCH_TARGET,
                  )}
                >
                  <BookOpenTextIcon
                    data-icon="inline-start"
                    className="opacity-70"
                  />
                  <span>{m.views_document_sidebar_all()}</span>
                </Button>
                {permission.can('UPDATE_FIELD') && (
                  <Link
                    to="/tables/$slug/field/$fieldId"
                    params={{ slug, fieldId: categoryField._id }}
                    className={cn(
                      buttonVariants({
                        variant: 'ghost',
                        size: 'icon-sm',
                        className: cn(
                          'size-auto p-0.5 rounded hover:bg-background/60 cursor-pointer',
                          TOUCH_TARGET,
                        ),
                      }),
                    )}
                    data-slot="button"
                    aria-label={m.views_document_sidebar_edit_category()}
                  >
                    <GearIcon className="opacity-70" />
                  </Link>
                )}
              </div>

              {canManageCategory && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className={cn(
                    'size-auto p-0.5 rounded hover:bg-background/60 cursor-pointer',
                    TOUCH_TARGET,
                  )}
                  aria-label={m.views_document_sidebar_add_section_root()}
                  onClick={() => handleOpenAdd(null)}
                >
                  <PlusIcon className="opacity-70" />
                </Button>
              )}
            </div>

            <DragDropProvider
              plugins={DND_PLUGINS}
              sensors={DOCUMENT_TREE_SENSORS}
              onDragOver={handleDragOver}
              onDragStart={handleDragStart}
              onDragEnd={detached(handleDragEnd)}
            >
              <div
                ref={setRootDropRef}
                data-over={isOverRoot || undefined}
                className="data-over:rounded-md data-over:bg-primary/5 data-over:ring-1 data-over:ring-primary/40"
              >
                <DocumentSidebarTree
                  selectedId={selectedId}
                  onSelect={(id) => {
                    leaveModes()
                    onSelect(id)
                  }}
                  openMap={openMap}
                  onToggle={toggleOpen}
                  editing={{
                    nodeId: editingNodeId,
                    label: editingLabel,
                    onLabelChange: setEditingLabel,
                    onStart: (canManageCategory && startEdit) || undefined,
                    onSave: () => void saveEdit(),
                    onCancel: cancelEdit,
                  }}
                  dragOver={{ id: dragOverId, mode: dragOverMode }}
                  nodeActions={
                    canManageCategory && (
                      <React.Fragment>
                        <DocumentSidebarTreeDragHandle />
                        <DocumentSidebarTreeMove
                          onMove={detached(handleMoveNode)}
                        />
                        <DocumentSidebarTreeAddChild onAdd={handleOpenAdd} />
                        <DocumentSidebarTreeMenu>
                          <DropdownMenuGroup>
                            <DocumentSidebarTreeMenuRename />
                            <DocumentSidebarTreeMenuAddChild
                              onAdd={handleOpenAdd}
                            />
                            <DocumentSidebarTreeMenuCreateArticle
                              onCreate={leaveModes}
                            />
                          </DropdownMenuGroup>
                          <DropdownMenuSeparator />
                          <DropdownMenuGroup>
                            <DocumentSidebarTreeMenuDelete
                              onDelete={handleRequestDelete}
                            />
                          </DropdownMenuGroup>
                        </DocumentSidebarTreeMenu>
                      </React.Fragment>
                    )
                  }
                >
                  <DocumentSidebarTreeNodes nodes={treeNodes} />
                </DocumentSidebarTree>
              </div>
            </DragDropProvider>
          </div>
        )}
      </aside>

      <DocumentSidebarAddDialog
        key={addParentId ?? 'root'}
        handle={addRequest.handle}
        parentLabel={parentLabel}
        onValid={onAddCategoryValid}
        isPending={addCategory.status === 'pending'}
      />

      <ConfirmDialog
        key={deleteRequest.target?.nonce ?? 0}
        handle={deleteRequest.handle}
        isPending={deleteCategory.status === 'pending'}
        testId="document-delete-section-dialog"
        onConfirm={(close) => void handleConfirmDelete(close)}
      >
        <ConfirmDialogHeader>
          <ConfirmDialogTitle>{deleteTitle}</ConfirmDialogTitle>
          <ConfirmDialogDescription>
            {deleteTarget &&
              m.views_document_sidebar_section_subsections_deleted_linked_articles(
                { label: deleteTarget.label },
              )}
          </ConfirmDialogDescription>
        </ConfirmDialogHeader>
        <ConfirmDialogFooter>
          <ConfirmDialogCancel />
          <ConfirmDialogConfirm>{m.common_delete()}</ConfirmDialogConfirm>
        </ConfirmDialogFooter>
      </ConfirmDialog>
    </div>
  )
}
