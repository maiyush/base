import { useState } from 'react'
import type React from 'react'

import type { TreeNode } from '#/lib/tree-nodes'
import {
  findNodeAndRemove,
  findNodeById,
  insertNodeAt,
  updateNodeLabel,
} from '#/lib/tree-nodes'

import type { NodeFormData } from './add-node-form'

type UseTreeEditorResult = {
  readonly treeData: Array<TreeNode>
  readonly selectedNodeId: string | null
  readonly editingNodeId: string | null
  readonly showAddForm: boolean
  readonly addFormType: 'root' | 'child'
  readonly setSelectedNodeId: React.Dispatch<
    React.SetStateAction<string | null>
  >
  readonly generateId: () => string
  readonly handleAddRootNode: () => void
  readonly handleAddChildNode: () => void
  readonly handleSaveNewNode: (nodeData: NodeFormData) => void
  readonly handleCancelAdd: () => void
  readonly handleEditNode: (nodeId: string) => void
  readonly handleSaveEdit: (nodeId: string, label: string) => void
  readonly handleCancelEdit: () => void
  readonly handleDeleteNode: () => void
  readonly handleReorder: (updatedData: Array<TreeNode>) => void
}

export const useTreeEditor = (
  initialData: Array<TreeNode> = [],
  onChange?: (data: Array<TreeNode>) => void,
): UseTreeEditorResult => {
  const [treeData, setTreeData] = useState<Array<TreeNode>>(initialData)
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null)
  const [showAddForm, setShowAddForm] = useState(false)
  const [addFormType, setAddFormType] = useState<'root' | 'child'>('root')

  const generateId = (): string =>
    Math.floor(100000 + Math.random() * 900000).toString()

  const commit = (updatedData: Array<TreeNode>): void => {
    setTreeData(updatedData)
    onChange?.(updatedData)
  }

  const handleAddRootNode = (): void => {
    setAddFormType('root')
    setShowAddForm(true)
  }

  const handleAddChildNode = (): void => {
    if (!selectedNodeId) return
    setAddFormType('child')
    setShowAddForm(true)
  }

  const handleSaveNewNode = (nodeData: NodeFormData): void => {
    const newNode: TreeNode = {
      id: nodeData.id,
      label: nodeData.label,
      selectable: nodeData.selectable,
      children: [],
    }

    // At the end of the list: of the root or of the selected node's children.
    let parentId: string | null = null
    let index = treeData.length
    if (addFormType === 'child' && selectedNodeId) {
      parentId = selectedNodeId
      index = findNodeById(treeData, selectedNodeId)?.children?.length ?? 0
    }
    const updatedData = insertNodeAt(treeData, parentId, index, newNode)
    commit(updatedData)
    setShowAddForm(false)
  }

  const handleCancelAdd = (): void => {
    setShowAddForm(false)
  }

  const handleEditNode = (nodeId: string): void => {
    setEditingNodeId(nodeId)
  }

  const handleSaveEdit = (nodeId: string, label: string): void => {
    if (!label.trim()) return

    const updatedData = updateNodeLabel(treeData, nodeId, label)
    commit(updatedData)
    setEditingNodeId(null)
  }

  const handleCancelEdit = (): void => {
    setEditingNodeId(null)
  }

  const handleDeleteNode = (): void => {
    if (!selectedNodeId) return
    const updatedData = findNodeAndRemove(treeData, selectedNodeId).updated
    commit(updatedData)
    setSelectedNodeId(null)
  }

  return {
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
    handleReorder: commit,
  }
}
