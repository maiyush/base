import React from 'react'

import { resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceFieldShowResponse } from '@lowcodejs/shared'

import { KanbanInlineEditable } from './kanban-row-description'

export function KanbanRowExtraFieldsSection({
  extraFields,
  editingFieldSlug,
  isExtraFieldEditable,
  onStartEdit,
  onSubmit,
  renderExtraField,
  renderExtraFieldEditor,
}: {
  readonly extraFields: ReadonlyArray<WorkspaceFieldShowResponse>
  readonly editingFieldSlug: string | null
  readonly isExtraFieldEditable: (field: WorkspaceFieldShowResponse) => boolean
  readonly onStartEdit: (slug: string) => void
  readonly onSubmit: () => void
  readonly renderExtraField: (
    field: WorkspaceFieldShowResponse,
  ) => React.JSX.Element
  readonly renderExtraFieldEditor: (
    field: WorkspaceFieldShowResponse,
  ) => React.JSX.Element
}): React.JSX.Element | null {
  if (extraFields.length === 0) return null

  return (
    <section
      data-slot="kanban-row-extra-fields"
      data-testid="kanban-row-extra-fields"
      className="mt-6 flex flex-col gap-4"
    >
      <h3 className="text-sm font-semibold">
        {m.views_kanban_row_extra_fields_additional_fields()}
      </h3>
      {extraFields.map((field) => {
        const isEditable = isExtraFieldEditable(field)
        const isEditing = editingFieldSlug === field.slug && isEditable
        return (
          <div
            key={field._id}
            className="flex flex-col gap-1"
          >
            {!isEditing && (
              <div className="text-xs text-muted-foreground">
                {resolveFieldLabel(field, 'detail')}
              </div>
            )}
            <KanbanInlineEditable
              isEditing={isEditing}
              editor={() => renderExtraFieldEditor(field)}
              onStartEdit={() => {
                if (!isEditable) return
                onStartEdit(field.slug)
              }}
              onSubmit={onSubmit}
            >
              {renderExtraField(field)}
            </KanbanInlineEditable>
          </div>
        )
      })}
    </section>
  )
}
