import { WarningCircleIcon } from '@phosphor-icons/react'
import React from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'

import { renderRowFormField } from '#/components/common/dynamic-field/render-row-form-field'
import { Alert, AlertDescription } from '#/components/ui/alert'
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
import { Empty, EmptyDescription, EmptyHeader } from '#/components/ui/empty'
import { Field, FieldGroup, FieldLabel } from '#/components/ui/field'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Spinner } from '#/components/ui/spinner'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { useFieldVisibility } from '#/hooks/use-table-permission'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useTableRowBulkUpdateMutation } from '#/integrations/tanstack-query/mutations/row'
import { detached } from '#/lib/detached'
import { FIELD_TYPE } from '#/lib/entity'
import type { FieldType } from '#/lib/entity'
import { handleApiError } from '#/lib/handle-api-error'
import type { FieldContext } from '#/lib/permission'
import { RowFormSchema } from '#/lib/row-form-schema'
import { hasRowValue } from '#/lib/row-read'
import {
  buildCreateRowDefaultValues,
  buildRowPayload,
  resolveFieldLabel,
} from '#/lib/table'
import type { CreateRowDefaultValue } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse as FieldRecord,
  Merge,
  RowPayloadValue,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

/**
 * Field types supported in mass editing: status/dropdown + simple
 * fields. Excludes relationship, file, field group, rich text,
 * reaction/evaluation and native fields (more complex controls).
 */
const BULK_EDITABLE_TYPES: ReadonlyArray<FieldType> = [
  FIELD_TYPE.TEXT_SHORT,
  FIELD_TYPE.DATE,
  FIELD_TYPE.DROPDOWN,
  FIELD_TYPE.CATEGORY,
  FIELD_TYPE.USER,
  FIELD_TYPE.USER_GROUP,
]

/**
 * A field hidden on the form for the user stays out (`isFieldVisible`
 * from `useFieldVisibility`): the server discards its write, and the screen
 * offered to mass edit what the user does not even see.
 */
export function getBulkEditableFields(
  table: WorkspaceTableShowResponse | undefined,
  isFieldVisible: (field: FieldRecord, context: FieldContext) => boolean,
): Array<FieldRecord> {
  return (table?.fields ?? []).filter(
    (field) =>
      !field.native &&
      !field.trashed &&
      BULK_EDITABLE_TYPES.includes(field.type) &&
      isFieldVisible(field, 'form'),
  )
}

type BulkEditFieldContentProps = {
  readonly slug: string
  readonly table?: WorkspaceTableShowResponse
  readonly selectedIds: Array<string>
  readonly onSuccess: () => void
}

type BulkEditFieldDialogProps = Merge<
  React.ComponentProps<typeof DialogTrigger>,
  BulkEditFieldContentProps
>

export function BulkEditFieldDialog({
  ref,
  slug,
  table,
  selectedIds,
  onSuccess,
  ...rest
}: BulkEditFieldDialogProps): React.JSX.Element {
  return (
    <Dialog modal={false}>
      <DialogTrigger
        {...rest}
        ref={ref}
      />
      <DialogContent>
        <BulkEditFieldContent
          slug={slug}
          table={table}
          selectedIds={selectedIds}
          onSuccess={onSuccess}
        />
      </DialogContent>
    </Dialog>
  )
}

function BulkEditFieldContent({
  slug,
  table,
  selectedIds,
  onSuccess,
}: BulkEditFieldContentProps): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()
  const { isFieldVisible } = useFieldVisibility()
  const editableFields = getBulkEditableFields(table, isFieldVisible)

  const [fieldId, setFieldId] = React.useState<string | null>(null)

  const selectedField =
    editableFields.find((field) => field._id === fieldId) ?? null

  const count = selectedIds.length

  const fieldItems = editableFields.map((field) => ({
    value: field._id,
    label: resolveFieldLabel(field),
  }))

  return (
    <React.Fragment>
      <DialogHeader>
        <DialogTitle>
          {m.views_bulk_edit_field_dialog_bulk_edit_field()}
        </DialogTitle>
        <DialogDescription>
          {m.views_bulk_edit_field_dialog_selected_records({ count: count })}
          {m.views_bulk_edit_field_dialog_choose_field_new_value_apply()}
        </DialogDescription>
      </DialogHeader>

      {editableFields.length === 0 && (
        <React.Fragment>
          <div className="grid flex-1 auto-rows-min gap-6">
            <Empty className="p-6">
              <EmptyHeader>
                <EmptyDescription>
                  {m.views_bulk_edit_field_dialog_no_field_table_bulk_edited()}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              {m.common_close()}
            </DialogClose>
          </DialogFooter>
        </React.Fragment>
      )}
      {editableFields.length > 0 && (
        <React.Fragment>
          {/* The selector stays outside the value form: the form remounts per field
              (`key`), and the Select along with it would lose focus on every switch. */}
          <div className="grid flex-1 auto-rows-min gap-6">
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="bulk-edit-field-select">
                  {m.views_bulk_edit_field_dialog_field()}
                </FieldLabel>
                <Select
                  items={fieldItems}
                  value={fieldId ?? ''}
                  onValueChange={(value) => setFieldId(value)}
                >
                  <SelectTrigger
                    id="bulk-edit-field-select"
                    data-testid="bulk-edit-field-select"
                    className="w-full"
                  >
                    <SelectValue
                      placeholder={m.views_bulk_edit_field_dialog_select_field()}
                    />
                  </SelectTrigger>
                  <SelectContent />
                </Select>
              </Field>
            </FieldGroup>
          </div>

          {selectedField && (
            <BulkEditValueForm
              key={selectedField._id}
              slug={slug}
              field={selectedField}
              ids={selectedIds}
              closeRef={closeRef}
              onDone={() => {
                close()
                onSuccess()
              }}
            />
          )}
          {!selectedField && (
            <DialogFooter>
              <DialogClose render={<Button variant="outline" />}>
                {m.common_cancel()}
              </DialogClose>
            </DialogFooter>
          )}
        </React.Fragment>
      )}
    </React.Fragment>
  )
}

type BulkEditValueFormProps = {
  readonly slug: string
  readonly field: FieldRecord
  readonly ids: Array<string>
  readonly onDone: () => void
  readonly closeRef: React.RefObject<HTMLButtonElement | null>
}

/** Empty in the payload: `null`, blank text or a list without items. */
function isEmptyPayloadValue(value: RowPayloadValue | undefined): boolean {
  return !hasRowValue(value)
}

function BulkEditValueForm({
  slug,
  field,
  ids,
  onDone,
  closeRef,
}: BulkEditValueFormProps): React.JSX.Element {
  const form = useForm<CreateRowDefaultValue>({
    defaultValues: buildCreateRowDefaultValues([field]),
    resolver: RowFormSchema.resolver([field]),
    mode: 'onTouched',
  })

  const bulkUpdate = useTableRowBulkUpdateMutation({
    async onSuccess(result, _variables, _onMutateResult, { client }) {
      await invalidateResources(client, [['rows', slug]])
      const failed = Object.keys(result.errors ?? {}).length

      const updated = m.views_bulk_edit_field_dialog_records_updated({
        count: result.modified,
      })
      toast.success(updated, {
        description:
          m.views_bulk_edit_field_dialog_selected_field_applied_records(),
      })

      if (failed > 0) {
        toast.warning(
          m.views_bulk_edit_field_dialog_records_not_updated({ count: failed }),
        )
      }

      onDone()
    },
    onError(error) {
      handleApiError(error, {
        context: m.feedback_bulk_edit_field_dialog_error_updating_records(),
      })
    },
  })

  const isPending = bulkUpdate.status === 'pending'

  // An empty value clears the field on every selected record. That went out on the first
  // "Aplicar", without warning -- one click with the field blank erased the column
  // of hundreds of records. Now empty asks for a second explicit click,
  // and touching the value disarms the confirmation.
  const [confirmClear, setConfirmClear] = React.useState(false)
  const watched = useWatch({ control: form.control, name: field.slug })
  const [seenWatched, setSeenWatched] = React.useState(watched)
  if (seenWatched !== watched) {
    setSeenWatched(watched)
    setConfirmClear(false)
  }

  let submitVariant: 'default' | 'destructive' = 'default'
  if (confirmClear) submitVariant = 'destructive'

  function onValid(value: CreateRowDefaultValue): void {
    if (isPending) return
    const data = buildRowPayload(value, [field])
    if (isEmptyPayloadValue(data[field.slug]) && !confirmClear) {
      setConfirmClear(true)
      return
    }
    bulkUpdate.mutate({ slug, ids, data })
  }

  return (
    <form
      data-testid="bulk-edit-value-form"
      onSubmit={detached(form.handleSubmit(onValid))}
    >
      <div className="grid flex-1 auto-rows-min gap-6">
        <AppField
          name={field.slug}
          control={form.control}
        >
          {renderRowFormField(field, { tableSlug: slug, disabled: isPending })}
        </AppField>

        {confirmClear && (
          <Alert variant="destructive">
            <WarningCircleIcon />
            <AlertDescription>
              {m.views_bulk_edit_field_dialog_clear_warning({
                name: field.name,
                count: ids.length,
              })}
            </AlertDescription>
          </Alert>
        )}
      </div>

      <DialogFooter>
        <DialogClose
          render={
            <Button
              ref={closeRef}
              type="button"
              variant="outline"
            />
          }
        >
          {m.common_cancel()}
        </DialogClose>
        <Button
          type="button"
          data-testid="bulk-edit-submit-btn"
          variant={submitVariant}
          disabled={isPending}
          onClick={() => void form.handleSubmit(onValid)()}
        >
          {isPending && <Spinner data-icon="inline-start" />}
          {!confirmClear && <span>{m.common_apply()}</span>}
          {confirmClear && (
            <span>
              {m.views_bulk_edit_field_dialog_clear_in({ count: ids.length })}
            </span>
          )}
        </Button>
      </DialogFooter>
    </form>
  )
}
