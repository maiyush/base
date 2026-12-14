import {
  CaretDownIcon,
  CaretRightIcon,
  DotsThreeIcon,
  FolderIcon,
  FolderOpenIcon,
} from '@phosphor-icons/react'
import React from 'react'

import { Button } from '#/components/ui/button'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
} from '#/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { Input } from '#/components/ui/input'
import { useRequiredContext } from '#/hooks/use-required-context'
import { cn } from '#/lib/cn'
import { m } from '#/paraglide/messages.js'
import type { Category } from '@lowcodejs/shared'

import { FILES_FOLDER_DRAG_TYPE, FILES_ROW_DRAG_TYPE } from './files-layout'
import { FilesContextActions, FilesDropdownActions } from './files-menu'
import type { FilesMenuAction } from './files-menu'

/** Where the dragged folder lands relative to the folder under the pointer. */
export type FolderDropZone = 'before' | 'inside' | 'after'

/** The folder in the tree: itself, the parent and the position among the siblings. */
export type FolderPlace = {
  readonly node: Category
  readonly parentId: string | null
  readonly index: number
}

type FolderTreeContextValue = {
  readonly selectedId: string | null
  readonly onSelect: (id: string) => void
  readonly isOpen: (id: string) => boolean
  readonly onToggle: (id: string) => void
  readonly canManage: boolean
  readonly editingId: string | null
  readonly onRename: (id: string, label: string) => void
  readonly onCancelRename: () => void
  readonly actionsFor: (place: FolderPlace) => ReadonlyArray<FilesMenuAction>
  readonly onDropFolder: (
    sourceId: string,
    target: FolderPlace,
    zone: FolderDropZone,
  ) => void
  readonly onDropRows: (
    ids: ReadonlyArray<string>,
    folderId: string,
    move: boolean,
  ) => void
  /** A cut folder: drawn faded until pasted. */
  readonly cutId: string | null
}

const FolderTreeContext = React.createContext<FolderTreeContextValue | null>(
  null,
)

function useFolderTree(consumer: string): FolderTreeContextValue {
  return useRequiredContext(FolderTreeContext, consumer, 'FilesFolderTree')
}

type FilesFolderTreeProps = {
  readonly value: FolderTreeContextValue
  readonly nodes: ReadonlyArray<Category>
}

/**
 * The folder tree of the "Navegação de Arquivos". The drag is native HTML5,
 * not dnd-kit: the same folder takes a folder (move) and a listing item
 * (associate), and the listing does not live inside a `DndContext`.
 */
export function FilesFolderTree({
  value,
  nodes,
}: FilesFolderTreeProps): React.JSX.Element {
  return (
    <FolderTreeContext.Provider value={value}>
      <ul
        role="tree"
        aria-label={m.tables_files_folders()}
        className="grid gap-0.5"
      >
        <FolderNodes
          nodes={nodes}
          parentId={null}
          depth={0}
        />
      </ul>
    </FolderTreeContext.Provider>
  )
}

function FolderNodes({
  nodes,
  parentId,
  depth,
}: {
  readonly nodes: ReadonlyArray<Category>
  readonly parentId: string | null
  readonly depth: number
}): React.JSX.Element {
  return (
    <React.Fragment>
      {nodes.map((node, index) => (
        <FolderNode
          key={node.id}
          place={{ node, parentId, index }}
          depth={depth}
        />
      ))}
    </React.Fragment>
  )
}

/** The zone by the pointer height: top quarter, bottom quarter, middle. */
function zoneOf(event: React.DragEvent<HTMLElement>): FolderDropZone {
  const rect = event.currentTarget.getBoundingClientRect()
  const offset = (event.clientY - rect.top) / rect.height
  if (offset < 0.25) return 'before'
  if (offset > 0.75) return 'after'
  return 'inside'
}

const ZONE_CLASS = {
  before: 'shadow-[inset_0_2px_0_0_var(--primary)]',
  inside: 'bg-primary/10 ring-1 ring-primary/40',
  after: 'shadow-[inset_0_-2px_0_0_var(--primary)]',
} satisfies Record<FolderDropZone, string>

function FolderNode({
  place,
  depth,
}: {
  readonly place: FolderPlace
  readonly depth: number
}): React.JSX.Element {
  const tree = useFolderTree('FolderNode')
  const { node } = place
  const children = node.children ?? []
  const hasChildren = children.length > 0
  const open = tree.isOpen(node.id)
  const selected = tree.selectedId === node.id
  const [zone, setZone] = React.useState<FolderDropZone | null>(null)
  const actions = tree.actionsFor(place)

  function handleDragStart(event: React.DragEvent<HTMLDivElement>): void {
    event.dataTransfer.setData(FILES_FOLDER_DRAG_TYPE, node.id)
    event.dataTransfer.effectAllowed = 'move'
  }

  function handleDragOver(event: React.DragEvent<HTMLDivElement>): void {
    const types = event.dataTransfer.types
    if (types.includes(FILES_ROW_DRAG_TYPE)) {
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
      setZone('inside')
      return
    }
    if (tree.canManage && types.includes(FILES_FOLDER_DRAG_TYPE)) {
      event.preventDefault()
      event.dataTransfer.dropEffect = 'move'
      setZone(zoneOf(event))
    }
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>): void {
    const dropZone = zone ?? 'inside'
    setZone(null)
    const rows = event.dataTransfer.getData(FILES_ROW_DRAG_TYPE)
    if (rows) {
      event.preventDefault()
      tree.onDropRows(rows.split(','), node.id, event.shiftKey)
      return
    }
    const folderId = event.dataTransfer.getData(FILES_FOLDER_DRAG_TYPE)
    if (!folderId || folderId === node.id) return
    event.preventDefault()
    tree.onDropFolder(folderId, place, dropZone)
  }

  let Caret = CaretRightIcon
  let toggleLabel = m.tables_files_expand_folder({ label: node.label })
  if (open) {
    Caret = CaretDownIcon
    toggleLabel = m.tables_files_collapse_folder({ label: node.label })
  }
  let Folder = FolderIcon
  if (selected) Folder = FolderOpenIcon

  return (
    <li
      role="treeitem"
      aria-expanded={(hasChildren && open) || undefined}
      aria-selected={selected}
      data-testid={`files-folder-${node.id}`}
    >
      <ContextMenu>
        <ContextMenuTrigger
          render={
            <div
              draggable={tree.canManage && tree.editingId !== node.id}
              onDragStart={handleDragStart}
              onDragOver={handleDragOver}
              onDragLeave={() => setZone(null)}
              onDrop={handleDrop}
              style={{ paddingLeft: `${depth * 14 + 4}px` }}
              className={cn(
                'group/folder flex items-center gap-1 rounded-md pr-1 text-sm hover:bg-muted/60',
                selected && 'bg-muted font-medium',
                tree.cutId === node.id && 'opacity-50',
                zone && ZONE_CLASS[zone],
              )}
            />
          }
        >
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={toggleLabel}
            className={cn(!hasChildren && 'invisible')}
            onClick={() => tree.onToggle(node.id)}
          >
            <Caret />
          </Button>

          {tree.editingId === node.id && (
            <FolderRenameInput
              label={node.label}
              onSave={(label) => tree.onRename(node.id, label)}
              onCancel={tree.onCancelRename}
            />
          )}

          {tree.editingId !== node.id && (
            <button
              type="button"
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
              onClick={() => tree.onSelect(node.id)}
            >
              <Folder
                weight="fill"
                className="size-4 shrink-0 text-amber-500"
              />
              <span className="truncate">{node.label}</span>
            </button>
          )}

          <DropdownMenu modal={false}>
            <DropdownMenuTrigger
              aria-label={m.tables_files_folder_actions({ label: node.label })}
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  className="opacity-0 group-hover/folder:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100"
                />
              }
            >
              <DotsThreeIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="w-56"
            >
              <FilesDropdownActions actions={actions} />
            </DropdownMenuContent>
          </DropdownMenu>
        </ContextMenuTrigger>
        <ContextMenuContent className="w-56">
          <FilesContextActions actions={actions} />
        </ContextMenuContent>
      </ContextMenu>

      {hasChildren && open && (
        <ul
          role="group"
          className="grid gap-0.5"
        >
          <FolderNodes
            nodes={children}
            parentId={node.id}
            depth={depth + 1}
          />
        </ul>
      )}
    </li>
  )
}

function FolderRenameInput({
  label,
  onSave,
  onCancel,
}: {
  readonly label: string
  readonly onSave: (label: string) => void
  readonly onCancel: () => void
}): React.JSX.Element {
  const [value, setValue] = React.useState(label)
  const inputRef = React.useRef<HTMLInputElement | null>(null)

  // The input is born from the menu "Renomear": the focus goes straight to it.
  React.useEffect((): void => {
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [])

  function save(): void {
    const next = value.trim()
    if (!next || next === label) {
      onCancel()
      return
    }
    onSave(next)
  }

  return (
    <Input
      ref={inputRef}
      aria-label={m.tables_files_folder_name_placeholder()}
      value={value}
      maxLength={255}
      className="h-7 flex-1"
      onChange={(event) => setValue(event.target.value)}
      onBlur={save}
      onKeyDown={(event) => {
        if (event.key === 'Enter') save()
        if (event.key === 'Escape') onCancel()
      }}
    />
  )
}
