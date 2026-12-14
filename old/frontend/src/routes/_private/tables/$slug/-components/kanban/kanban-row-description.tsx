import React from 'react'

import { onActivateKey } from '#/lib/popup-keys'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import { TableRowTextLongCell } from '../table-cells/table-row-text-long-cell'

/**
 * A card field edited in place: in edit mode, the editor inside a form; otherwise,
 * the clickable value that opens the edit. Description and additional fields use the same.
 */
export function KanbanInlineEditable({
  isEditing,
  editor,
  onStartEdit,
  onSubmit,
  children,
}: {
  readonly isEditing: boolean
  readonly editor: () => React.ReactNode
  readonly onStartEdit: () => void
  readonly onSubmit: () => void
  readonly children: React.ReactNode
}): React.JSX.Element {
  if (isEditing) {
    return (
      <form
        data-slot="kanban-field-editor"
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit()
        }}
      >
        {editor()}
      </form>
    )
  }
  return (
    <KanbanInlineTrigger onStartEdit={onStartEdit}>
      {children}
    </KanbanInlineTrigger>
  )
}

/**
 * The clickable value that opens the edit in place. It is separate from
 * `KanbanInlineEditable` because the members and dates editor is the quick
 * form one, with another form and another `data-slot`, but the opening gesture is the same.
 */
export function KanbanInlineTrigger({
  label,
  onStartEdit,
  children,
}: {
  readonly label?: string
  readonly onStartEdit: () => void
  readonly children: React.ReactNode
}): React.JSX.Element {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={label}
      className="w-full text-left rounded-md border border-transparent px-2 py-1 -ml-2 hover:border-muted-foreground/30 hover:bg-muted/30 cursor-pointer"
      onClick={onStartEdit}
      onKeyDown={onActivateKey(onStartEdit)}
    >
      {children}
    </div>
  )
}

export function KanbanRowDescriptionSection({
  row,
  descriptionField,
  editingFieldSlug,
  onStartEdit,
  renderEditor,
  onSubmit,
}: {
  readonly row: WorkspaceRowShowResponse
  readonly descriptionField: WorkspaceFieldShowResponse
  readonly editingFieldSlug: string | null
  readonly onStartEdit: (slug: string) => void
  readonly renderEditor: (
    field: WorkspaceFieldShowResponse,
  ) => React.JSX.Element
  readonly onSubmit: () => void
}): React.JSX.Element {
  const isEditing = editingFieldSlug === descriptionField.slug

  return (
    <section
      data-slot="kanban-row-description"
      data-testid="kanban-row-description"
      className="mt-6 flex flex-col gap-2"
    >
      {!isEditing && (
        <h3 className="text-sm font-semibold">{m.common_description()}</h3>
      )}
      <KanbanInlineEditable
        isEditing={isEditing}
        editor={() => renderEditor(descriptionField)}
        onStartEdit={() => onStartEdit(descriptionField.slug)}
        onSubmit={onSubmit}
      >
        <TableRowTextLongCell
          row={row}
          field={descriptionField}
        />
      </KanbanInlineEditable>
    </section>
  )
}
