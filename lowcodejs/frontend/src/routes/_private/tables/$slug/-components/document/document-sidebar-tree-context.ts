import type { useSortable } from '@dnd-kit/react/sortable'
import React from 'react'

import type { CatNode } from '#/lib/document-helpers'
import type { DropMode } from '#/lib/tree-nodes'

/** A section inline rename: the node being edited, the text and the three steps. */
export type DocumentTreeEditing = {
  readonly nodeId: string | null
  readonly label: string
  readonly onLabelChange: (value: string) => void
  /** Missing: double click does not rename (whoever does not manage the category). */
  readonly onStart?: (nodeId: string, label: string) => void
  readonly onSave: () => void
  readonly onCancel: () => void
}

type DocumentSidebarTreeContextValue = {
  readonly selectedId: string | null
  /** Single click, already told apart from the double click by the root delay. */
  readonly select: (id: string) => void
  /** Double click: enters the rename when the tree allows. */
  readonly startEdit: (nodeId: string, label: string) => void
  readonly openMap: Record<string, boolean>
  readonly onToggle: (id: string) => void
  readonly editing: DocumentTreeEditing
  readonly dragOver: { readonly id: string | null; readonly mode: DropMode }
  /** The actions of each node; mounted once by the screen, repeated per node. */
  readonly nodeActions: React.ReactNode
}

export const DocumentSidebarTreeContext =
  React.createContext<DocumentSidebarTreeContextValue | null>(null)

export function useDocumentSidebarTreeContext(
  consumer: string,
): DocumentSidebarTreeContextValue {
  const context = React.use(DocumentSidebarTreeContext)
  if (!context) {
    throw new Error(
      `<${consumer}> precisa estar dentro de <DocumentSidebarTree>`,
    )
  }
  return context
}

type DocumentSidebarTreeNodeContextValue = {
  readonly node: CatNode
  /** Position among the siblings and how many they are: the click "move" reads both. */
  readonly index: number
  readonly count: number
  /** The node `useSortable` `handleRef`: the handle is what starts the drag. */
  readonly handleRef: ReturnType<typeof useSortable>['handleRef']
}

export const DocumentSidebarTreeNodeContext =
  React.createContext<DocumentSidebarTreeNodeContextValue | null>(null)

/** The node the action is on: each action part acts on it. */
export function useDocumentSidebarTreeNode(
  consumer: string,
): DocumentSidebarTreeNodeContextValue {
  const context = React.use(DocumentSidebarTreeNodeContext)
  if (!context) {
    throw new Error(
      `<${consumer}> precisa estar dentro das acoes de um no da arvore`,
    )
  }
  return context
}
