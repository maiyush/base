import { BellIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react'
import React from 'react'
import { useForm, useWatch } from 'react-hook-form'

import {
  ConfirmDialog,
  ConfirmDialogCancel,
  ConfirmDialogConfirm,
  ConfirmDialogDescription,
  ConfirmDialogFooter,
  ConfirmDialogHeader,
  ConfirmDialogTitle,
} from '#/components/common/confirm-dialog'
import { renderRowFormField } from '#/components/common/dynamic-field/render-row-form-field'
import { TableRowUserField } from '#/components/common/dynamic-field/table-row-user-field'
import { NumberField, NumberFieldInput } from '#/components/common/number-field'
import { SubmitButton } from '#/components/common/submit-button'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#/components/ui/dialog'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import type { SelectItemData } from '#/components/ui/select'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Textarea } from '#/components/ui/textarea'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { fieldErrorText } from '#/integrations/react-hook-form/field-value'
import { HTTPError } from '#/integrations/tanstack-query/http'
import { numberFieldText, numberFieldValue } from '#/lib/br-number'
import {
  roundUpToHalfHour,
  toDateTimeLocalInputValue,
} from '#/lib/calendar-helpers'
import type {
  CalendarEventItem,
  CalendarResolvedFields,
} from '#/lib/calendar-helpers'
import type { DialogHandle } from '#/lib/dialog-handle'
import { FIELD_TYPE } from '#/lib/entity'
import { errorId, invalidProps } from '#/lib/form-a11y'
import { parseLocalISO } from '#/lib/local-calendar'
import { readFirst, readText, toGroupItems } from '#/lib/row-read'
import type { FieldValue, RowValues } from '#/lib/table'
import {
  buildCreateRowDefaultValues,
  buildUpdateRowDefaultValues,
  resolveFieldLabel,
} from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse as FieldRecord,
  Merge,
  RowFieldGroupItem,
  RowFieldGroupItemValue,
  WorkspaceFieldDropdownResponse,
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { GroupRowsDataTable } from '../group-rows'

/**
 * The event form values: the five calendar own fields,
 * plus the table extra fields, which are dynamic and therefore go through the
 * index. The index is `FieldValue` -- the same contract as `RowValues` --, and not
 * `unknown`: they are row form values like any other.
 */
type CalendarEventFormValues = Merge<
  {
    title: string
    description: string
    start: string
    end: string
    color: string
  },
  { [slug: string]: FieldValue }
>

/** What the dialog hands over on save; the caller builds the row payload. */
export type CalendarEventPayload = {
  readonly title: string
  readonly description: string
  readonly start: Date
  readonly end: Date
  readonly colorOptionId: string | null
  // `Partial`: the value of an extra field may be missing in the form, and goes
  // on as `undefined`, as it always did.
  readonly extraValues: Partial<RowValues>
}

type CalendarEventContentProps = {
  readonly mode: 'create' | 'edit'
  readonly fields: CalendarResolvedFields
  readonly event: CalendarEventItem | null
  readonly defaultStartDate?: Date | null
  readonly isPending: boolean
  readonly extraFields?: Array<FieldRecord>
  readonly tableSlug?: string
  readonly table?: WorkspaceTableShowResponse
  readonly onSubmit: (payload: CalendarEventPayload) => Promise<void> | void
  readonly onDelete?: (onDone: () => void) => void
  readonly onOpenRecord?: (row: WorkspaceRowShowResponse) => void
  readonly close: () => void
  readonly closeRef: React.RefObject<HTMLButtonElement | null>
}

type CalendarEventDialogProps = Merge<
  Merge<
    Omit<React.ComponentProps<typeof DialogTrigger>, 'onSubmit'>,
    Omit<CalendarEventContentProps, 'close' | 'closeRef'>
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

/** Label, input and the field error linked through `aria-describedby`. */
function EventInputField({
  id,
  label,
  error,
  ...props
}: Merge<
  React.ComponentProps<typeof Input>,
  {
    readonly id: string
    readonly label: string
    readonly error: string | undefined
  }
>): React.JSX.Element {
  return (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        {...invalidProps(Boolean(error), id)}
        {...props}
      />
      {error && (
        <FieldError
          id={errorId(id)}
          errors={[error]}
        />
      )}
    </Field>
  )
}

// The reminder unit comes as a single-id list (dropdown) or loose text.
function reminderUnit(item: RowFieldGroupItem): string {
  return readText(readFirst(item.unidade)) ?? ''
}

function getColorOptions(
  fields: CalendarResolvedFields,
): Array<WorkspaceFieldDropdownResponse> {
  return fields.colorField?.dropdown ?? []
}

function getBaseExtraFields(
  fields: CalendarResolvedFields,
): Array<FieldRecord> {
  return [fields.participantsField, fields.reminderField].filter(
    (f): f is FieldRecord => Boolean(f),
  )
}

function getInitialValues(args: {
  event: CalendarEventItem | null
  defaultStartDate?: Date | null
  fields: CalendarResolvedFields
  extraFields?: Array<FieldRecord>
}): CalendarEventFormValues {
  const { event, defaultStartDate, fields, extraFields = [] } = args
  const colorOptions = getColorOptions(fields)
  const defaultColor = colorOptions[0]?.id ?? ''
  const allExtras = [...getBaseExtraFields(fields), ...extraFields]

  if (event) {
    const selectedColorId =
      colorOptions.find((option) => option.color === event.color)?.id ??
      colorOptions.find((option) => option.label === event.colorLabel)?.id ??
      ''

    const extras = buildUpdateRowDefaultValues(event.row, allExtras)

    // FIELD_GROUP defaults to [{}] but reminders should default to []
    if (fields.reminderField) {
      const slug = fields.reminderField.slug
      extras[slug] = toGroupItems(event.row[slug])
    }

    return {
      title: event.title,
      description: event.description ?? '',
      start: toDateTimeLocalInputValue(event.start),
      end: toDateTimeLocalInputValue(event.end),
      color: selectedColorId || defaultColor,
      ...extras,
    }
  }

  // Start at the next round time and one hour long, as calendars
  // usually suggest.
  const start = roundUpToHalfHour(defaultStartDate ?? new Date())
  const end = new Date(start.getTime() + 60 * 60 * 1000)

  const createDefaults = buildCreateRowDefaultValues(allExtras)

  // FIELD_GROUP defaults to [{}] but reminders should start empty
  if (fields.reminderField) {
    createDefaults[fields.reminderField.slug] = []
  }

  return {
    title: '',
    description: '',
    start: toDateTimeLocalInputValue(start),
    end: toDateTimeLocalInputValue(end),
    color: defaultColor,
    ...createDefaults,
  }
}

export function CalendarEventDialog({
  ref,
  handle,
  mode,
  fields,
  event,
  defaultStartDate,
  isPending,
  extraFields,
  tableSlug,
  table,
  onSubmit,
  onDelete,
  onOpenRecord,
  ...rest
}: CalendarEventDialogProps): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()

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
        data-slot="calendar-event-dialog"
        data-testid="calendar-event-dialog"
        className="sm:max-w-xl"
      >
        <CalendarEventDialogBody
          mode={mode}
          fields={fields}
          event={event}
          defaultStartDate={defaultStartDate}
          isPending={isPending}
          extraFields={extraFields}
          tableSlug={tableSlug}
          table={table}
          onSubmit={onSubmit}
          onDelete={onDelete}
          onOpenRecord={onOpenRecord}
          close={close}
          closeRef={closeRef}
        />
      </DialogContent>
    </Dialog>
  )
}

function CalendarEventDialogBody({
  mode,
  fields,
  event,
  defaultStartDate,
  isPending,
  extraFields = [],
  tableSlug = '',
  table,
  onSubmit,
  onDelete,
  onOpenRecord,
  close,
  closeRef,
}: CalendarEventContentProps): React.JSX.Element {
  const form = useForm<CalendarEventFormValues>({
    defaultValues: getInitialValues({
      event,
      defaultStartDate,
      fields,
      extraFields,
    }),
    mode: 'onTouched',
  })

  async function onValid(value: CalendarEventFormValues): Promise<void> {
    const startDate = parseLocalISO(value.start)
    const endDate = parseLocalISO(value.end)

    // The message goes to the field that failed, not a single sentence for all.
    let hasError = false
    if (!value.title.trim()) {
      form.setError('title', {
        message: m.views_calendar_event_title_required(),
      })
      hasError = true
    }
    if (!startDate) {
      form.setError('start', {
        message: m.views_calendar_event_start_required(),
      })
      hasError = true
    }
    if (!endDate) {
      form.setError('end', { message: m.views_calendar_event_end_required() })
      hasError = true
    }
    if (startDate && endDate && endDate.getTime() <= startDate.getTime()) {
      form.setError('end', {
        message: m.views_calendar_event_end_after_start(),
      })
      hasError = true
    }
    if (hasError || !startDate || !endDate) return

    const extraValues: Partial<RowValues> = {}
    for (const field of [...getBaseExtraFields(fields), ...extraFields]) {
      extraValues[field.slug] = value[field.slug]
    }

    // The server rejection already becomes a toast in the mutation onError; the dialog stays
    // open. Without the catch, the rejected mutateAsync escaped the `void
    // handleSubmit()` as an unhandled error (VIEW-CALENDAR-02).
    try {
      await onSubmit({
        title: value.title.trim(),
        description: value.description.trim(),
        start: startDate,
        end: endDate,
        colorOptionId: value.color || null,
        extraValues,
      })
    } catch (error) {
      applyServerFieldErrors(error)
      return
    }
    close()
  }

  // The API 422 comes by the table field slug; the form calls the
  // five own fields by another name.
  function applyServerFieldErrors(caught: unknown): void {
    const errors = HTTPError.from(caught)?.errors
    if (!errors) return
    const nameBySlug = new Map<string, string>()
    const own: Array<[FieldRecord | undefined, string]> = [
      [fields.titleField, 'title'],
      [fields.descriptionField, 'description'],
      [fields.startField, 'start'],
      [fields.endField, 'end'],
      [fields.colorField, 'color'],
    ]
    for (const [field, name] of own) {
      if (field) nameBySlug.set(field.slug, name)
    }
    for (const field of [...getBaseExtraFields(fields), ...extraFields]) {
      nameBySlug.set(field.slug, field.slug)
    }
    for (const [key, message] of Object.entries(errors)) {
      const name = nameBySlug.get(key.split('.')[0] ?? key)
      if (name) form.setError(name, { type: 'server', message })
    }
  }

  const fieldErrors = form.formState.errors
  function errorText(name: string): string | undefined {
    return fieldErrorText(fieldErrors[name]?.message)
  }

  const values = useWatch({ control: form.control })
  const colorOptions = getColorOptions(fields)
  const colorValue = values.color ?? ''

  // The color dot is part of the label, so it travels along in `items`:
  // that is where the Select trigger takes what to show from.
  const colorItems: Array<SelectItemData> = colorOptions.map((option) => ({
    value: option.id,
    label: (
      <span className="inline-flex items-center gap-2">
        <span
          className="size-2.5 rounded-full"
          style={{ backgroundColor: option.color ?? '#999' }}
        />
        <span>{option.label}</span>
      </span>
    ),
  }))

  const reminderSlug = fields.reminderField?.slug
  let reminderItems: Array<RowFieldGroupItem> = []
  if (reminderSlug) reminderItems = toGroupItems(values[reminderSlug])
  const hasIncompleteReminder = reminderItems.some((item) => {
    const val = String(item.valor ?? '').trim()
    return !val || !reminderUnit(item).trim()
  })

  // Title, start and end are checked on submit, with the message on the
  // field; here only an incomplete reminder holds the button.
  const canSubmit = !hasIncompleteReminder

  // The alert names the event, not "este agendamento".
  let deleteTargetLabel: string = m.views_calendar_event_this_event()
  if (event?.title) deleteTargetLabel = `"${event.title}"`

  return (
    <form
      onSubmit={(submitEvent) => {
        submitEvent.preventDefault()
        void form.handleSubmit(onValid)()
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {mode === 'create' && m.views_calendar_event_dialog_new_appointment()}
          {mode !== 'create' &&
            m.views_calendar_event_dialog_edit_appointment()}
        </DialogTitle>
        <DialogDescription>
          {mode === 'create' &&
            m.views_calendar_event_dialog_create_record_calendar()}
          {mode !== 'create' &&
            m.views_calendar_event_dialog_update_data_selected_calendar_record()}
        </DialogDescription>
      </DialogHeader>

      <FieldGroup className="gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <EventInputField
              id="calendar-event-title"
              label={m.common_title()}
              error={errorText('title')}
              value={values.title}
              onChange={(e) => {
                form.setValue('title', e.target.value)
                form.clearErrors('title')
              }}
              placeholder={m.views_calendar_event_dialog_e_g_team_meeting()}
            />
          </div>

          {fields.colorField && colorOptions.length > 0 && (
            <div>
              <Field>
                <FieldLabel htmlFor="calendar-event-color">
                  {m.views_calendar_event_dialog_color()}
                </FieldLabel>
                <Select
                  items={colorItems}
                  value={colorValue}
                  onValueChange={(value) => {
                    form.setValue('color', value)
                  }}
                >
                  <SelectTrigger
                    id="calendar-event-color"
                    className="cursor-pointer"
                  >
                    <SelectValue
                      placeholder={m.views_calendar_event_dialog_select_color()}
                    />
                  </SelectTrigger>
                  <SelectContent />
                </Select>
              </Field>
            </div>
          )}
        </div>

        <Field>
          <FieldLabel htmlFor="calendar-event-description">
            {m.common_description()}
          </FieldLabel>
          <Textarea
            id="calendar-event-description"
            value={values.description}
            onChange={(e) => form.setValue('description', e.target.value)}
            placeholder={m.views_calendar_event_dialog_appointment_details_optional()}
            className="min-h-24"
          />
        </Field>

        <FieldGroup className="grid gap-3 sm:grid-cols-2">
          <EventInputField
            id="calendar-event-start"
            label={m.views_calendar_event_dialog_start()}
            type="datetime-local"
            error={errorText('start')}
            value={values.start}
            onChange={(e) => {
              form.setValue('start', e.target.value)
              form.clearErrors(['start', 'end'])
            }}
          />

          <EventInputField
            id="calendar-event-end"
            label={m.views_calendar_event_dialog_end()}
            type="datetime-local"
            error={errorText('end')}
            value={values.end}
            onChange={(e) => {
              form.setValue('end', e.target.value)
              form.clearErrors('end')
            }}
          />
        </FieldGroup>

        {fields.participantsField && (
          <AppField
            name={fields.participantsField.slug}
            control={form.control}
          >
            <TableRowUserField field={fields.participantsField} />
          </AppField>
        )}

        {fields.reminderField && (
          <CalendarEventReminders
            reminderField={fields.reminderField}
            table={table}
            items={reminderItems}
            onChange={(next) => {
              if (reminderSlug) form.setValue(reminderSlug, next)
            }}
          />
        )}

        {extraFields.length > 0 && (
          <FieldSet className="gap-3">
            <FieldLegend
              variant="label"
              className="mb-0 font-semibold"
            >
              {m.views_calendar_event_dialog_additional_fields()}
            </FieldLegend>
            {extraFields.map((field) => (
              <AppField
                key={field._id}
                name={field.slug}
                control={form.control}
              >
                <CalendarEventExtraField
                  field={field}
                  event={event}
                  table={table}
                  tableSlug={tableSlug}
                />
              </AppField>
            ))}
          </FieldSet>
        )}

        {hasIncompleteReminder && (
          <FieldError>
            {m.views_calendar_event_dialog_fill_remove_incomplete_reminders()}
          </FieldError>
        )}
      </FieldGroup>

      <DialogFooter className="mt-4 sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {mode === 'edit' && event && onOpenRecord && (
            <Button
              type="button"
              variant="outline"
              className="cursor-pointer"
              onClick={() => onOpenRecord(event.row)}
              disabled={isPending}
            >
              {m.views_calendar_event_dialog_open_record()}
            </Button>
          )}
          {mode === 'edit' && onDelete && (
            <ConfirmDialog
              render={
                <Button
                  type="button"
                  variant="destructive"
                  className="cursor-pointer"
                  disabled={isPending}
                >
                  {m.common_delete()}
                </Button>
              }
              isPending={isPending}
              testId="calendar-delete-dialog"
              onConfirm={(closeConfirm) => {
                onDelete(() => {
                  closeConfirm()
                  close()
                })
              }}
            >
              <ConfirmDialogHeader>
                <ConfirmDialogTitle>
                  {m.views_calendar_event_dialog_delete({ deleteTargetLabel })}
                </ConfirmDialogTitle>
                <ConfirmDialogDescription>
                  {m.views_calendar_event_dialog_appointment_leaves_calendar_action_cannot()}
                </ConfirmDialogDescription>
              </ConfirmDialogHeader>
              <ConfirmDialogFooter>
                <ConfirmDialogCancel />
                <ConfirmDialogConfirm data-testid="calendar-delete-btn">
                  {m.views_calendar_event_dialog_delete_appointment()}
                </ConfirmDialogConfirm>
              </ConfirmDialogFooter>
            </ConfirmDialog>
          )}
        </div>

        <div className="flex gap-2">
          {/*
            No `disabled={isPending}` here, for the same reason
            `confirm-dialog` records: `close()` is a `.click()` on the
            `closeRef` element, and Base UI swallows a click on a disabled button.
            The success callback runs before the commit that would reset
            `isPending`, so the dialog stayed stuck open. The pending state
            only disables the primary action.
          */}
          <DialogClose
            render={
              <Button
                ref={closeRef}
                type="button"
                variant="outline"
                className="cursor-pointer"
              />
            }
          >
            {m.common_cancel()}
          </DialogClose>
          <SubmitButton
            data-testid="calendar-event-submit-btn"
            className="cursor-pointer"
            pending={isPending}
            disabled={!canSubmit}
          >
            <span>
              {mode === 'create' && m.common_create()}
              {mode !== 'create' && m.common_save()}
            </span>
          </SubmitButton>
        </div>
      </DialogFooter>
    </form>
  )
}

/** The event reminders: amount + unit, before the start. */
function CalendarEventReminders({
  reminderField,
  table,
  items,
  onChange,
}: {
  readonly reminderField: FieldRecord
  readonly table: WorkspaceTableShowResponse | undefined
  readonly items: ReadonlyArray<RowFieldGroupItem>
  readonly onChange: (items: Array<RowFieldGroupItem>) => void
}): React.JSX.Element {
  const groupSlug = reminderField.group?.slug
  const group = table?.groups?.find((g) => g.slug === groupSlug)
  const unitSubField = group?.fields?.find((f) => f.slug === 'unidade')
  let unitOptions: Array<WorkspaceFieldDropdownResponse> = [
    { id: 'minutos', label: m.views_calendar_reminder_minutes(), color: null },
    { id: 'horas', label: m.views_calendar_reminder_hours(), color: null },
    { id: 'dias', label: m.views_calendar_reminder_days(), color: null },
  ]
  if (unitSubField?.dropdown) unitOptions = unitSubField.dropdown

  const unitItems: Array<SelectItemData> = unitOptions.map((opt) => ({
    value: opt.id,
    label: opt.label,
  }))

  const addReminder = (): void => {
    onChange([...items, { valor: '30', unidade: ['minutos'] }])
  }

  const removeReminder = (index: number): void => {
    onChange(items.filter((_, i) => i !== index))
  }

  const updateItem = (
    index: number,
    key: string,
    val: RowFieldGroupItemValue,
  ): void => {
    onChange(
      items.map((item, i) => {
        if (i === index) return { ...item, [key]: val }
        return item
      }),
    )
  }

  return (
    <section
      aria-labelledby="calendar-event-reminders-title"
      className="flex flex-col gap-2"
    >
      <div className="flex items-center justify-between">
        <span
          id="calendar-event-reminders-title"
          className="text-sm font-medium flex items-center gap-1.5"
        >
          <BellIcon className="size-3.5" />
          {m.views_calendar_event_dialog_reminders()}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="cursor-pointer text-xs"
          onClick={addReminder}
        >
          <PlusIcon data-icon="inline-start" />
          {m.common_add()}
        </Button>
      </div>
      {items.map((item, index) => (
        <div
          key={index}
          className="flex items-center gap-2 rounded-lg border bg-background p-2"
        >
          <span className="text-sm text-muted-foreground shrink-0">
            {m.views_calendar_event_dialog_notify()}
          </span>
          <NumberField
            min={1}
            className="w-20"
            // The reminder value travels as text in the group.
            value={numberFieldValue(String(item.valor ?? ''))}
            onValueChange={(value) =>
              updateItem(index, 'valor', numberFieldText(value))
            }
          >
            <NumberFieldInput
              aria-label={m.views_calendar_event_dialog_reminder_amount()}
            />
          </NumberField>
          <Select
            items={unitItems}
            value={reminderUnit(item)}
            onValueChange={(v) => updateItem(index, 'unidade', [v])}
          >
            <SelectTrigger
              aria-label={m.views_calendar_event_dialog_reminder_unit()}
              className="w-28 cursor-pointer"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent />
          </Select>
          <span className="text-sm text-muted-foreground shrink-0">
            {m.views_calendar_event_dialog_before()}
          </span>
          <div className="ml-auto">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="shrink-0 cursor-pointer text-muted-foreground hover:text-destructive"
              onClick={() => removeReminder(index)}
              aria-label={m.views_calendar_event_dialog_delete_reminder()}
            >
              <TrashIcon />
            </Button>
          </div>
        </div>
      ))}
    </section>
  )
}

/**
 * A table extra field in the event form. Group items are
 * saved through the group-rows endpoints, which require `rowId`: on edit goes the
 * items table; on create, the notice to save the event first.
 */
function CalendarEventExtraField({
  field,
  event,
  table,
  tableSlug,
}: {
  readonly field: FieldRecord
  readonly event: CalendarEventItem | null
  readonly table: WorkspaceTableShowResponse | undefined
  readonly tableSlug: string
}): React.JSX.Element | null {
  if (field.type !== FIELD_TYPE.FIELD_GROUP) {
    return renderRowFormField(field, { tableSlug, relationship: true })
  }
  if (event && table) {
    return (
      <GroupRowsDataTable
        tableSlug={tableSlug}
        rowId={event.rowId}
        field={field}
        table={table}
      />
    )
  }
  return (
    <Field>
      <FieldTitle>{resolveFieldLabel(field, 'detail')}</FieldTitle>
      <FieldDescription className="rounded-md border border-dashed p-3">
        {m.views_calendar_event_dialog_save_appointment_add_items_group()}
      </FieldDescription>
    </Field>
  )
}
