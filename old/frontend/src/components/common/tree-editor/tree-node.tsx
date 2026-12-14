import { DragDropProvider, DragOverlay } from '@dnd-kit/react'
import type {
  DragEndEvent,
  DragOverEvent,
  DragStartEvent,
} from '@dnd-kit/react'
import { useSortable } from '@dnd-kit/react/sortable'
import {
  CaretDownIcon,
  CaretUpIcon,
  DotsSixVerticalIcon,
  PlusIcon,
} from '@phosphor-icons/react'
import React, { useState } from 'react'

import { MoveButtons } from '#/components/common/move-buttons'
import { Button } from '#/components/ui/button'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '#/components/ui/empty'
import { Toggle } from '#/components/ui/toggle'
import { cn } from '#/lib/cn'
import { DND_PLUGINS, dndSensors } from '#/lib/dnd'
import type { DropMode, TreeNode } from '#/lib/tree-nodes'
import {
  TREE_COLLISION,
  TREE_ROOT,
  TREE_SORTABLE_PLUGINS,
  findNodeById,
  getDropTarget,
  moveNode,
  moveNodeByStep,
  treeDrop,
} from '#/lib/tree-nodes'
import { m } from '#/paraglide/messages.js'

import { AddNodeForm } from './add-node-form'
import { TreeNodeItem } from './tree-node-item'
import { useTreeEditor } from './use-tree-editor'

// At module level: a new function on every render would reconfigure the sensors.
const TREE_SENSORS = dndSensors(4)

type TreeEditorProps = {
  readonly initialData?: Array<TreeNode>
  readonly onChange?: (data: Array<TreeNode>) => void
  readonly className?: string
}

type SortableTreeNodeItemProps = {
  readonly node: TreeNode
  /** Position among the siblings: the keyboard jumps in its order. */
  readonly index: number
  /** How many siblings: the "move" button at the edge is disabled. */
  readonly count: number
  /** "Move" by click among the siblings, the alternative to dragging. */
  readonly onMove: (nodeId: string, step: -1 | 1) => void
  readonly level: number
  readonly parentId: string | null
  readonly selectedNodeId: string | null
  readonly editingNodeId: string | null
  readonly dragMode: boolean
  readonly dropMode?: DropMode
  readonly onSelect: (id: string) => void
  readonly onEdit: (id: string) => void
  readonly onAddChild: () => void
  readonly onDelete: () => void
  readonly onSaveEdit: (id: string, label: string) => void
  readonly onCancelEdit: () => void
  readonly children?: React.ReactNode
}

function SortableTreeNodeItem({
  node,
  index,
  count,
  onMove,
  level,
  parentId,
  selectedNodeId,
  editingNodeId,
  dragMode,
  dropMode,
  onSelect,
  onEdit,
  onAddChild,
  onDelete,
  onSaveEdit,
  onCancelEdit,
  children,
}: SortableTreeNodeItemProps): React.JSX.Element {
  const isEditing = editingNodeId === node.id
  const isSelected = selectedNodeId === node.id
  const canDrag = dragMode && !isEditing
  const { ref, targetRef, handleRef, isDragSource } = useSortable({
    id: node.id,
    index,
    group: parentId ?? TREE_ROOT,
    data: { parentId, label: node.label },
    disabled: !canDrag,
    plugins: TREE_SORTABLE_PLUGINS,
    collisionDetector: TREE_COLLISION,
  })
  // Outside drag mode there is no handle, and `Accessibility` would make the whole
  // node the drag button (`role`, `tabindex`): there it is only a target.
  let nodeRef = targetRef
  if (canDrag) nodeRef = ref

  return (
    <TreeNodeItem
      node={node}
      level={level}
      isSelected={isSelected}
      isEditing={isEditing}
      dragMode={dragMode}
      dropMode={dropMode}
      onSelect={() => onSelect(node.id)}
      onEdit={() => onEdit(node.id)}
      onAddChild={onAddChild}
      onDelete={onDelete}
      onSaveEdit={(label) => onSaveEdit(node.id, label)}
      onCancelEdit={onCancelEdit}
      nodeRef={nodeRef}
      handleRef={handleRef}
      moveButtons={
        <MoveButtons
          item={node.label}
          index={index}
          count={count}
          disabled={!canDrag}
          onMove={(step) => onMove(node.id, step)}
        />
      }
      isDragging={isDragSource}
    >
      {children}
    </TreeNodeItem>
  )
}

export const TreeEditor: React.FC<TreeEditorProps> = ({
  initialData = [],
  onChange,
  className,
}) => {
  const [expandedView, setExpandedView] = useState(false)
  const [dragMode, setDragMode] = useState(false)
  const [dragOverId, setDragOverId] = useState<string | null>(null)
  const [dragOverMode, setDragOverMode] = useState<DropMode>(null)
  const [activeDragId, setActiveDragId] = useState<string | null>(null)
  const {
    treeData,
    selectedNodeId,
    editingNodeId,
    showAddForm,
    addFormType,
    setSelectedNodeId,
    generateId,
    handleAddRootNode,
    handleAddChildNode,
    handleSaveNewNode,
    handleCancelAdd,
    handleEditNode,
    handleSaveEdit,
    handleCancelEdit,
    handleDeleteNode,
    handleReorder,
  } = useTreeEditor(initialData, onChange)

  const resetDrag = (): void => {
    setDragOverId(null)
    setDragOverMode(null)
    setActiveDragId(null)
  }

  // Canceled (Esc) also arrives here, with `canceled`: `treeDrop` discards it.
  const handleDragEnd = (event: DragEndEvent): void => {
    if (!dragMode) return
    resetDrag()
    const drop = treeDrop(event)
    if (!drop) return
    const next = moveNode(treeData, drop)
    if (next) handleReorder(next)
  }

  const handleMove = (nodeId: string, step: -1 | 1): void => {
    const next = moveNodeByStep(treeData, nodeId, step)
    if (next) handleReorder(next)
  }

  const handleDragOver = (event: DragOverEvent): void => {
    if (!dragMode) return
    const target = getDropTarget(treeData, event)
    setDragOverId(target?.id ?? null)
    setDragOverMode(target?.mode ?? null)
  }

  const handleDragStart = (event: DragStartEvent): void => {
    if (!dragMode) return
    const { source } = event.operation
    if (source) setActiveDragId(String(source.id))
  }

  const renderNodeList = (
    nodes: Array<TreeNode>,
    level: number,
    parentId: string | null,
  ): React.ReactNode => {
    return (
      <React.Fragment>
        {nodes.map((node, index) => {
          let nodeDropMode: DropMode = null
          if (dragOverId === node.id) {
            nodeDropMode = dragOverMode
          }
          return (
            <SortableTreeNodeItem
              key={node.id}
              node={node}
              index={index}
              count={nodes.length}
              onMove={handleMove}
              level={level}
              parentId={parentId}
              selectedNodeId={selectedNodeId}
              editingNodeId={editingNodeId}
              dragMode={dragMode}
              dropMode={nodeDropMode}
              onSelect={setSelectedNodeId}
              onEdit={handleEditNode}
              onAddChild={handleAddChildNode}
              onDelete={handleDeleteNode}
              onSaveEdit={handleSaveEdit}
              onCancelEdit={handleCancelEdit}
            >
              {node.children &&
                node.children.length > 0 &&
                renderNodeList(node.children, level + 1, node.id)}
            </SortableTreeNodeItem>
          )
        })}
      </React.Fragment>
    )
  }

  let dragModeLabel = m.kit_tree_enable_reorder()
  if (dragMode) {
    dragModeLabel = m.kit_tree_disable_reorder()
  }

  return (
    <div
      data-slot="tree-editor"
      data-testid="tree-node"
      className={cn('w-full', className)}
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-end gap-2">
          <Button
            type="button"
            onClick={handleAddRootNode}
            size="sm"
            variant="outline"
          >
            <PlusIcon data-icon="inline-start" />
            {m.common_add()}
          </Button>
          <Button
            type="button"
            onClick={() => setExpandedView((prev) => !prev)}
            size="sm"
            variant="outline"
          >
            {expandedView && (
              <>
                <CaretUpIcon data-icon="inline-start" />
                {m.kit_tree_node_collapse()}
              </>
            )}
            {!expandedView && (
              <>
                <CaretDownIcon data-icon="inline-start" />
                {m.kit_tree_node_expand()}
              </>
            )}
          </Button>
          <Toggle
            size="sm"
            variant="outline"
            className="data-pressed:border-primary data-pressed:text-primary"
            pressed={dragMode}
            onPressedChange={setDragMode}
            title={dragModeLabel}
          >
            <DotsSixVerticalIcon data-icon="inline-start" />
            {m.kit_tree_node_arrange()}
          </Toggle>
        </div>

        {showAddForm && (
          <AddNodeForm
            type={addFormType}
            parentNodeLabel={
              (selectedNodeId &&
                findNodeById(treeData, selectedNodeId)?.label) ||
              undefined
            }
            onSave={handleSaveNewNode}
            onCancel={handleCancelAdd}
            generateId={generateId}
          />
        )}

        <div className="relative">
          {treeData.length > 0 && (
            <div className="rounded-md border bg-background text-sm shadow-sm">
              <div
                data-expanded={expandedView || undefined}
                className="overflow-y-auto p-1 max-h-[50dvh] sm:max-h-60 data-expanded:max-h-none sm:data-expanded:max-h-none"
              >
                <DragDropProvider
                  plugins={DND_PLUGINS}
                  sensors={TREE_SENSORS}
                  onDragOver={handleDragOver}
                  onDragStart={handleDragStart}
                  onDragEnd={handleDragEnd}
                >
                  <div
                    role="tree"
                    aria-label={m.kit_tree_node_tree_items()}
                  >
                    {renderNodeList(treeData, 0, null)}
                  </div>
                  <DragOverlay>
                    {activeDragId && (
                      <TreeNodeItem
                        node={
                          findNodeById(treeData, activeDragId) ?? {
                            id: activeDragId,
                            label: '',
                          }
                        }
                        level={0}
                        isSelected={false}
                        isEditing={false}
                        dragMode={true}
                        onSelect={() => {}}
                        onEdit={() => {}}
                        onAddChild={() => {}}
                        onDelete={() => {}}
                        onSaveEdit={() => {}}
                        onCancelEdit={() => {}}
                      />
                    )}
                  </DragOverlay>
                </DragDropProvider>
              </div>
            </div>
          )}
          {treeData.length === 0 && (
            <Empty className="rounded-md border border-solid bg-background p-6">
              <EmptyHeader className="gap-1">
                <EmptyTitle className="text-sm font-normal text-muted-foreground">
                  {m.kit_tree_node_no_item_selected()}
                </EmptyTitle>
                <EmptyDescription className="text-xs">
                  {m.kit_tree_node_click_add_get_started()}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </div>
      </div>
    </div>
  )
}
