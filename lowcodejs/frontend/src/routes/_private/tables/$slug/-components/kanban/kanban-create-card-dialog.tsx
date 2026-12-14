import { TrashIcon } from '@phosphor-icons/react'
import React from 'react'
import { useForm, useWatch } from 'react-hook-form'

import { renderRowFormField } from '#/components/common/dynamic-field/render-row-form-field'
import { TableRowDateField } from '#/components/common/dynamic-field/table-row-date-field'
import { TableRowFileField } from '#/components/common/dynamic-field/table-row-file-field'
import { TableRowTextField } from '#/components/common/dynamic-field/table-row-text-field'
import { TableRowUserField } from '#/components/common/dynamic-field/table-row-user-field'
import { SubmitButton } from '#/components/common/submit-button'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Checkbox } from '#/components/ui/checkbox'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#/components/ui/dialog'
import { Empty, EmptyDescription, EmptyHeader } from '#/components/ui/empty'
import { FieldError, FieldGroup } from '#/components/ui/field'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemGroup,
  ItemTitle,
} from '#/components/ui/item'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { badgeStyleFromColor } from '#/lib/chip-color'
import { settle } from '#/lib/detached'
import type { DialogHandle } from '#/lib/dialog-handle'
import { FIELD_TYPE } from '#/lib/entity'
import { applyHTTPErrorToForm } from '#/lib/form-errors'
import { isTaskDone } from '#/lib/kanban-helpers'
import type { FieldMap } from '#/lib/kanban-helpers'
import { watchedFirstLabel, watchedGroupItems } from '#/lib/row-form-value'
import type { RowValues, RowWatchedValues } from '#/lib/table'
import { textOf } from '#/lib/text-of'
import { m } from '#/paraglide/messages.js'
import type {
  Merge,
  RowFieldGroupItem,
  WorkspaceFieldShowResponse,
} from '@lowcodejs/shared'

import { KanbanTaskAddInput } from './kanban-row-tasks'

// A field group is saved through the group-rows endpoints, which require the rowId.
// On a new card (still without a rowId) we only show the notice to save first.
function GroupFieldCreateHint({
  name,
}: {
  readonly name: string
}): React.JSX.Element {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm font-medium ml-2">{name}</span>
      <Empty className="border p-3">
        <EmptyHeader>
          <EmptyDescription>
            {m.views_kanban_create_card_dialog_save_card_add_items_group()}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    </div>
  )
}

/**
 * The label of the first item picked in a relationship field: the selected
 * value keeps `{ value, label }`, where label is the item name.
 */
function firstRelationshipLabel(
  values: RowWatchedValues,
  slugs: ReadonlyArray<string>,
): string {
  for (const slug of slugs) {
    const label = watchedFirstLabel(values[slug])
    if (label) return label
  }
  return ''
}

/** The new card tasks: still in the form, without the saved group. */
function KanbanCreateCardTasks({
  tasks,
  draft,
  onDraftChange,
  onTasksChange,
}: {
  readonly tasks: ReadonlyArray<RowFieldGroupItem>
  readonly draft: string
  readonly onDraftChange: (value: string) => void
  readonly onTasksChange: (tasks: Array<RowFieldGroupItem>) => void
}): React.JSX.Element {
  const addTask = (): void => {
    const title = draft.trim()
    if (!title) return
    onTasksChange([...tasks, { titulo: title, realizado: ['nao'] }])
    onDraftChange('')
  }

  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">
        {m.views_kanban_create_card_dialog_tasks()}
      </h3>
      <ItemGroup className="gap-2">
        {tasks.map((task, index) => (
          <Item
            key={`${index}-${String(task.titulo ?? '')}`}
            role="listitem"
            variant="outline"
            size="xs"
            className="bg-background"
          >
            <Checkbox
              aria-label={m.views_kanban_create_card_dialog_complete_task({
                value: String(task.titulo ?? ''),
              })}
              checked={isTaskDone(task)}
              onCheckedChange={(checked) => {
                let realizado = 'nao'
                if (checked) realizado = 'sim'
                onTasksChange(
                  tasks.map((item, itemIndex) => {
                    if (itemIndex !== index) return item
                    return { ...item, realizado: [realizado] }
                  }),
                )
              }}
            />
            <ItemContent>
              <ItemTitle>{String(task.titulo ?? '-')}</ItemTitle>
            </ItemContent>
            <ItemActions>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="cursor-pointer text-muted-foreground hover:text-destructive"
                onClick={() =>
                  onTasksChange(tasks.filter((_, i) => i !== index))
                }
                aria-label={m.views_kanban_create_card_dialog_delete_task()}
              >
                <TrashIcon />
              </Button>
            </ItemActions>
          </Item>
        ))}
      </ItemGroup>

      <KanbanTaskAddInput
        value={draft}
        onChange={onDraftChange}
        onAdd={addTask}
      />
    </section>
  )
}

type CreateCardContentProps = {
  /** The card initial values, built by the view owner. */
  readonly defaultValues: RowValues
  /** The card submit; the mutation still belongs to the view owner. */
  readonly onValid: (values: RowValues) => void | Promise<void>
  readonly fields: FieldMap
  readonly extraFields: ReadonlyArray<WorkspaceFieldShowResponse>
  readonly tableSlug: string
  readonly createColumnOption?: {
    readonly id: string
    readonly label: string
    readonly color?: string | null
  }
  readonly isSubmitting: boolean
}

type CreateCardProps = Merge<
  Merge<
    Omit<React.ComponentProps<typeof DialogTrigger>, 'form'>,
    CreateCardContentProps
  >,
  {
    /**
     * Who opens it, when there is no user click. See `createDialogHandle`
     * in `lib/dialog-handle`: a trigger mounted in the same commit does not have
     * `onClick` yet, and the caller `ref.click()` opens nothing.
     */
    readonly handle?: DialogHandle
  }
>

export function KanbanCreateCardDialog({
  defaultValues,
  onValid,
  ref,
  handle,
  fields,
  extraFields,
  tableSlug,
  createColumnOption,
  isSubmitting,
  ...rest
}: CreateCardProps): React.JSX.Element {
  return (
    <Dialog
      modal={false}
      handle={handle}
    >
      {/* Opened through `handle`: no trigger to render. */}
      {!handle && (
        <DialogTrigger
          {...rest}
          ref={ref}
        />
      )}
      <DialogContent
        data-slot="kanban-create-card-dialog"
        data-testid="kanban-create-card-dialog"
        className="h-dialog max-w-dialog-full overflow-hidden p-0 max-sm:h-dvh max-sm:max-h-dvh max-sm:max-w-full max-sm:rounded-none sm:w-[min(95vw,1400px)] sm:max-w-300 lg:max-w-350"
      >
        {/* Inner part mounted only when open: the form resets itself on close. */}
        <KanbanCreateCardForm
          defaultValues={defaultValues}
          onValid={onValid}
          fields={fields}
          extraFields={extraFields}
          tableSlug={tableSlug}
          createColumnOption={createColumnOption}
          isSubmitting={isSubmitting}
        />
      </DialogContent>
    </Dialog>
  )
}

function KanbanCreateCardForm({
  defaultValues,
  onValid,
  fields,
  extraFields,
  tableSlug,
  createColumnOption,
  isSubmitting,
}: CreateCardContentProps): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()
  const form = useForm<RowValues>({
    defaultValues,
    mode: 'onTouched',
  })

  // The form field names are the slugs, and `defaultValues` already carries
  // one key per drawn field -- it is the list the API error map
  // needs to know what a field is and what becomes a root error.
  const formFields = Object.keys(defaultValues)

  // The mutation `isSubmitting` only disables the button on the next render, and the
  // second click of a double click arrives first: the ref holds the submit right
  // away (they were two POSTs, two cards).
  const submittingRef = React.useRef(false)

  async function handleValid(values: RowValues): Promise<void> {
    if (submittingRef.current) return
    submittingRef.current = true
    // No `finally`: compiler 1.0 does not compile `try`/`finally` (BuildHIR).
    try {
      await onValid(values)
    } catch (error) {
      submittingRef.current = false
      // The 422 goes back to the field that caused it; an error that is not a field one becomes a
      // toast or a root error. Without this the dialog only closed with a generic
      // toast and the required field was left unmarked.
      applyHTTPErrorToForm({
        form,
        error,
        fields: formFields,
        context: m.feedback_kanban_create_card_dialog_error_creating_card(),
        toastId: 'kanban-create-card',
      })
      return
    }
    submittingRef.current = false
    close()
  }

  // Auto-fills the Title from the item picked in a source field
  // (Chamado / Caso de Uso / Caso de Teste / any relationship). The selected
  // value keeps { value, label }, where label is the item name. This is
  // form logic and lives with it; before it lived in the view owner, which
  // needed the `form` at hand just because of this.
  const relationshipFieldSlugs = extraFields
    .filter((field) => field.type === FIELD_TYPE.RELATIONSHIP)
    .map((field) => field.slug)

  const formValues = useWatch({ control: form.control })
  const relationshipSeedLabel = firstRelationshipLabel(
    formValues,
    relationshipFieldSlugs,
  )

  React.useEffect(() => {
    if (!fields.title || !relationshipSeedLabel) return
    const titleSlug = fields.title.slug
    const values: RowWatchedValues = form.getValues()
    const currentTitle = textOf(values[titleSlug] ?? '').trim()
    // Only fills when empty; if there is text already, it does not overwrite.
    if (currentTitle) return
    form.setValue(titleSlug, relationshipSeedLabel)
  }, [form, fields.title, relationshipSeedLabel])

  const tasksValue = useWatch({
    control: form.control,
    name: fields.tasks?.slug ?? '__kanbanTasks',
  })
  const taskDraft = useWatch({
    control: form.control,
    name: '__kanbanTaskDraft',
  })

  let dialogDescription: string = m.views_kanban_create_card_description()
  if (createColumnOption?.label) {
    dialogDescription = m.views_kanban_create_card_in_column({
      column: createColumnOption.label,
    })
  }

  const tasks = watchedGroupItems(tasksValue)

  return (
    <form
      className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px] h-full min-h-0"
      onSubmit={(event) => settle(form.handleSubmit(handleValid)(event))}
    >
      <div className="overflow-y-auto min-h-0 p-6 grid content-start gap-6">
        <DialogHeader>
          <DialogTitle className="text-2xl font-semibold">
            {m.views_kanban_create_card_dialog_new_card()}
          </DialogTitle>
          <DialogDescription>{dialogDescription}</DialogDescription>
        </DialogHeader>

        {fields.title && (
          <AppField
            name={fields.title.slug}
            control={form.control}
          >
            <TableRowTextField field={fields.title} />
          </AppField>
        )}

        {(fields.members || fields.startDate || fields.dueDate) && (
          <FieldGroup className="grid grid-cols-1 gap-4 md:grid-cols-4">
            {fields.members && (
              <div className="md:col-span-2">
                <AppField
                  name={fields.members.slug}
                  control={form.control}
                >
                  <TableRowUserField field={fields.members} />
                </AppField>
              </div>
            )}
            {fields.startDate && (
              <div className="md:col-span-1">
                <AppField
                  name={fields.startDate.slug}
                  control={form.control}
                >
                  <TableRowDateField field={fields.startDate} />
                </AppField>
              </div>
            )}
            {fields.dueDate && (
              <div className="md:col-span-1">
                <AppField
                  name={fields.dueDate.slug}
                  control={form.control}
                >
                  <TableRowDateField field={fields.dueDate} />
                </AppField>
              </div>
            )}
          </FieldGroup>
        )}

        {fields.description && (
          <AppField
            name={fields.description.slug}
            control={form.control}
          >
            {renderRowFormField(fields.description, { tableSlug })}
          </AppField>
        )}

        {fields.tasks && (
          <KanbanCreateCardTasks
            tasks={tasks}
            draft={textOf(taskDraft ?? '')}
            onDraftChange={(value) => form.setValue('__kanbanTaskDraft', value)}
            onTasksChange={(next) => {
              if (fields.tasks) form.setValue(fields.tasks.slug, next)
            }}
          />
        )}

        {fields.attachments && (
          <AppField
            name={fields.attachments.slug}
            control={form.control}
          >
            {fields.attachments.type === FIELD_TYPE.FIELD_GROUP && (
              <GroupFieldCreateHint name="Anexos" />
            )}
            {fields.attachments.type !== FIELD_TYPE.FIELD_GROUP && (
              <TableRowFileField
                field={{ ...fields.attachments, name: 'Anexos' }}
              />
            )}
          </AppField>
        )}

        {extraFields.length > 0 && (
          <section className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold">
              {m.views_kanban_create_card_dialog_additional_fields()}
            </h3>
            {extraFields.map((field) => (
              <AppField
                key={field._id}
                name={field.slug}
                control={form.control}
              >
                {field.type === FIELD_TYPE.FIELD_GROUP && (
                  <GroupFieldCreateHint name={field.name} />
                )}
                {field.type !== FIELD_TYPE.FIELD_GROUP &&
                  renderRowFormField(field, {
                    tableSlug,
                    relationship: true,
                  })}
              </AppField>
            ))}
          </section>
        )}
      </div>

      <aside className="border-l bg-muted/30 flex flex-col min-h-0">
        <div className="flex-1 min-h-0 overflow-y-auto p-4">
          <div className="flex flex-col items-start gap-2">
            <p className="text-xs uppercase text-muted-foreground">
              {m.views_kanban_create_card_dialog_list()}
            </p>
            {createColumnOption && (
              <Badge
                variant="outline"
                style={badgeStyleFromColor(createColumnOption.color)}
              >
                {createColumnOption.label}
              </Badge>
            )}
            {!createColumnOption && (
              <span className="text-sm text-muted-foreground">-</span>
            )}
          </div>
        </div>

        <div className="border-t bg-muted/40 p-4 flex flex-col gap-2 shrink-0">
          {/* What the API complained about and matches no drawn field -- a
              native, a group path. Without this the error existed in the form and
              showed nowhere: `applyHTTPErrorToForm` fires no toast
              when it handled the error. */}
          {form.formState.errors.root && (
            <FieldError errors={[form.formState.errors.root]} />
          )}
          <DialogClose
            render={
              <Button
                ref={closeRef}
                type="button"
                variant="ghost"
                className="cursor-pointer"
              />
            }
          >
            {m.common_cancel()}
          </DialogClose>
          <SubmitButton
            pending={isSubmitting}
            data-testid="kanban-create-card-btn"
            className="cursor-pointer"
          >
            {m.views_kanban_create_card_dialog_create_card()}
          </SubmitButton>
        </div>
      </aside>
    </form>
  )
}
