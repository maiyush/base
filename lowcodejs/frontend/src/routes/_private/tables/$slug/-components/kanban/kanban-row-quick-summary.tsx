import React from 'react'
import type { UseFormReturn } from 'react-hook-form'

import { cn } from '#/lib/cn'
import type { KanbanEditTarget } from '#/lib/kanban-helpers'
import type { RowValues } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import { KanbanInlineTrigger } from './kanban-row-description'
import { KanbanQuickFieldEditor } from './kanban-row-quick-actions'
import { TableRowDateCell } from '../table-cells/table-row-date-cell'
import { TableRowUserCell } from '../table-cells/table-row-user-cell'

type SummaryFields = {
  readonly members?: WorkspaceFieldShowResponse
  readonly startDate?: WorkspaceFieldShowResponse
  readonly dueDate?: WorkspaceFieldShowResponse
  readonly list?: WorkspaceFieldShowResponse
}

type SummaryProps = {
  readonly row: WorkspaceRowShowResponse
  readonly fields: SummaryFields
  readonly editTarget: KanbanEditTarget | null
  readonly setEditTarget: (value: KanbanEditTarget | null) => void
  readonly form: UseFormReturn<RowValues>
  readonly onValid: (values: RowValues) => void | Promise<void>
  readonly tableSlug: string
}

type Item = {
  readonly target: KanbanEditTarget
  readonly title: string
  readonly span: string
  readonly field: WorkspaceFieldShowResponse | undefined
}

/**
 * Card members, start date and due date. Each value is clickable and
 * opens the editor in place, like the description and the additional fields; the outside
 * click saves and Esc cancels, in the dialog.
 */
export function KanbanRowQuickSummary({
  row,
  fields,
  editTarget,
  setEditTarget,
  form,
  onValid,
  tableSlug,
}: SummaryProps): React.JSX.Element | null {
  const items: ReadonlyArray<Item> = [
    {
      target: 'members',
      title: m.views_kanban_row_dialog_members(),
      span: 'md:col-span-2',
      field: fields.members,
    },
    {
      target: 'start',
      title: m.views_kanban_row_dialog_start_date(),
      span: 'md:col-span-1',
      field: fields.startDate,
    },
    {
      target: 'due',
      title: m.views_kanban_row_dialog_due_date(),
      span: 'md:col-span-1',
      field: fields.dueDate,
    },
  ]
  const present = items.filter((item) => item.field)
  if (present.length === 0) return null

  return (
    <section
      data-slot="kanban-row-quick-summary"
      data-testid="kanban-row-quick-summary"
      className="mt-4 grid gap-3 md:grid-cols-4"
    >
      {present.map(({ target, title, span, field }) => {
        if (!field) return null
        const isEditing = editTarget === target
        return (
          <div
            key={target}
            className={cn(
              'flex flex-col items-start gap-1',
              isEditing && 'md:col-span-4',
              !isEditing && span,
            )}
          >
            {!isEditing && (
              <p className="text-xs uppercase text-muted-foreground">{title}</p>
            )}
            {isEditing && (
              <KanbanQuickFieldEditor
                target={target}
                fields={fields}
                form={form}
                onValid={onValid}
                tableSlug={tableSlug}
                className="w-full"
              />
            )}
            {!isEditing && (
              <KanbanInlineTrigger
                label={m.views_kanban_quick_edit({
                  target: title.toLowerCase(),
                })}
                onStartEdit={() => setEditTarget(target)}
              >
                {target === 'members' && (
                  <TableRowUserCell
                    row={row}
                    field={field}
                  />
                )}
                {target !== 'members' && (
                  <TableRowDateCell
                    row={row}
                    field={field}
                  />
                )}
              </KanbanInlineTrigger>
            )}
          </div>
        )
      })}
    </section>
  )
}
