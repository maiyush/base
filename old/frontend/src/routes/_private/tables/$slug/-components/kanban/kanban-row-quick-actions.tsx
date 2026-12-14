import { CalendarIcon, ColumnsIcon, UserPlusIcon } from '@phosphor-icons/react'
import type { UseFormReturn } from 'react-hook-form'

import { TableRowDateField } from '#/components/common/dynamic-field/table-row-date-field'
import { TableRowDropdownField } from '#/components/common/dynamic-field/table-row-dropdown-field'
import { TableRowUserField } from '#/components/common/dynamic-field/table-row-user-field'
import { Button } from '#/components/ui/button'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { cn } from '#/lib/cn'
import { detached } from '#/lib/detached'
import type { KanbanEditTarget } from '#/lib/kanban-helpers'
import type { RowValues } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorUserShowResponse,
  WorkspaceFieldShowResponse,
} from '@lowcodejs/shared'

import { MemberAvatars } from './kanban-card'

type EditTarget = KanbanEditTarget | null

type QuickActionsProps = {
  readonly form: UseFormReturn<RowValues>
  /** The quick form submit; the form is created by the dialog owner. */
  readonly onValid: (values: RowValues) => void | Promise<void>
  readonly members: ReadonlyArray<AdministratorUserShowResponse | string>
  readonly fields: {
    readonly members?: WorkspaceFieldShowResponse
    readonly startDate?: WorkspaceFieldShowResponse
    readonly dueDate?: WorkspaceFieldShowResponse
    readonly list?: WorkspaceFieldShowResponse
  }
  readonly editTarget: EditTarget
  readonly setEditTarget: (value: EditTarget) => void
  readonly tableSlug: string
}

export function KanbanRowQuickActions({
  form,
  onValid,
  members,
  fields,
  editTarget,
  setEditTarget,
  tableSlug,
}: QuickActionsProps): React.JSX.Element {
  return (
    <>
      <div
        data-slot="kanban-row-quick-actions"
        data-testid="kanban-row-quick-actions"
        className="mt-4 flex flex-wrap items-center gap-2"
      >
        <MemberAvatars
          members={members}
          max={members.length}
          avatarClassName="size-7"
          fallbackClassName="text-meta"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="kanban-edit-members-btn"
          onClick={() => setEditTarget('members')}
          className="!cursor-pointer"
        >
          <UserPlusIcon data-icon="inline-start" />
          <span>{m.views_kanban_row_quick_actions_members()}</span>
        </Button>
        {fields.startDate && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setEditTarget('start')}
            className="cursor-pointer"
          >
            <CalendarIcon data-icon="inline-start" />
            <span>{m.views_kanban_row_quick_actions_start_date()}</span>
          </Button>
        )}
        {fields.dueDate && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setEditTarget('due')}
            className="!cursor-pointer"
          >
            <CalendarIcon data-icon="inline-start" />
            <span>{m.views_kanban_row_quick_actions_due_date()}</span>
          </Button>
        )}
        {fields.list && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="kanban-edit-list-btn"
            onClick={() => setEditTarget('list')}
            className="!cursor-pointer"
          >
            <ColumnsIcon data-icon="inline-start" />
            <span>{m.views_kanban_row_quick_actions_list()}</span>
          </Button>
        )}
      </div>

      {editTarget === 'list' && (
        <KanbanQuickFieldEditor
          target={editTarget}
          fields={fields}
          form={form}
          onValid={onValid}
          tableSlug={tableSlug}
          className="mt-4"
        />
      )}
    </>
  )
}

type QuickFieldEditorProps = {
  readonly target: KanbanEditTarget
  readonly fields: QuickActionsProps['fields']
  readonly form: UseFormReturn<RowValues>
  readonly onValid: (values: RowValues) => void | Promise<void>
  readonly tableSlug: string
  readonly className?: string
}

/**
 * The open quick field editor (members, dates, list), in the dialog form.
 * Members and dates open in place of the value, in the summary section; the list opens
 * right below the buttons. The outside click saves, through the `data-slot` below.
 */
export function KanbanQuickFieldEditor({
  target,
  fields,
  form,
  onValid,
  tableSlug,
  className,
}: QuickFieldEditorProps): React.JSX.Element {
  return (
    <form
      data-slot="kanban-quick-editor"
      className={cn('rounded-md border bg-muted/30 p-4', className)}
      onSubmit={detached(form.handleSubmit(onValid))}
    >
      <div className="min-w-0">
        {target === 'members' && fields.members && (
          <AppField
            name={fields.members.slug}
            control={form.control}
          >
            <TableRowUserField field={fields.members} />
          </AppField>
        )}
        {target === 'start' && fields.startDate && (
          <AppField
            name={fields.startDate.slug}
            control={form.control}
          >
            <TableRowDateField field={fields.startDate} />
          </AppField>
        )}
        {target === 'due' && fields.dueDate && (
          <AppField
            name={fields.dueDate.slug}
            control={form.control}
          >
            <TableRowDateField field={fields.dueDate} />
          </AppField>
        )}
        {target === 'list' && fields.list && (
          <AppField
            name={fields.list.slug}
            control={form.control}
          >
            <TableRowDropdownField
              field={fields.list}
              tableSlug={tableSlug}
            />
          </AppField>
        )}
      </div>
    </form>
  )
}
