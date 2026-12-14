import { useQuery } from '@tanstack/react-query'
import * as React from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'

import {
  UploadingProvider,
  useIsUploading,
} from '#/components/common/uploading-context'
import { Button } from '#/components/ui/button'
import { ScrollArea } from '#/components/ui/scroll-area'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '#/components/ui/sheet'
import { Spinner } from '#/components/ui/spinner'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { useExtensionActive } from '#/hooks/use-session'
import { FieldIdPrefixProvider } from '#/integrations/react-hook-form/use-field-validation'
import { useTableRowCreateMutation } from '#/integrations/tanstack-query/mutations/row'
import { conditionalFieldsRuntimeQueryOptions } from '#/integrations/tanstack-query/queries/extensions/forms'
import {
  omitHiddenConditionalValues,
  resolveConditionalVisibility,
} from '#/lib/conditional-form-rules'
import { detached } from '#/lib/detached'
import type { DialogHandle } from '#/lib/dialog-handle'
import { FIELD_TYPE } from '#/lib/entity'
import { setRowFieldErrors } from '#/lib/form-errors'
import { handleApiError } from '#/lib/handle-api-error'
import { sortFieldsFor } from '#/lib/layout-pickers'
import { isFieldShownInContext } from '#/lib/permission'
import { RowFormSchema } from '#/lib/row-form-schema'
import type { CreateRowDefaultValue } from '#/lib/table'
import { buildCreateRowDefaultValues, buildRowPayload } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { RowFormFieldCell } from './render-row-form-field'

type RelatedRowCreateDialogProps = {
  readonly table: WorkspaceTableShowResponse
  readonly onCreated: (row: WorkspaceRowShowResponse) => void
  /**
   * Who opens it: the "Novo registro" lives in the combobox popup, it is not a trigger of the
   * Sheet. With a handle there is no hidden button in the tree (see `lib/dialog-handle`).
   */
  readonly handle: DialogHandle
}

/**
 * The sub-form does not show RELATIONSHIP (no relationship-of-relationship),
 * nor REACTION/EVALUATION/group.
 */
const HIDDEN_IN_SUBFORM = new Set<WorkspaceFieldShowResponse['type']>([
  FIELD_TYPE.REACTION,
  FIELD_TYPE.EVALUATION,
  FIELD_TYPE.FIELD_GROUP,
  FIELD_TYPE.RELATIONSHIP,
])

function getFormFields(
  table: WorkspaceTableShowResponse,
): Array<WorkspaceFieldShowResponse> {
  return sortFieldsFor(
    table,
    'form',
    table.fields.filter(
      (field) => !field.trashed && isFieldShownInContext(field, 'form'),
    ),
  )
}

function RelatedRowCreateDialogContent({
  table,
  onCreated,
}: Omit<RelatedRowCreateDialogProps, 'handle'>): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()
  const isUploading = useIsUploading()
  const fields = getFormFields(table)
  const conditionalFieldsActive = useExtensionActive('conditional-fields')
  const conditionalConfig = useQuery(
    conditionalFieldsRuntimeQueryOptions(table.slug, conditionalFieldsActive),
  )

  const form = useForm<CreateRowDefaultValue>({
    defaultValues: buildCreateRowDefaultValues(fields),
    resolver: RowFormSchema.resolver(fields),
    mode: 'onTouched',
  })

  const create = useTableRowCreateMutation({
    onSuccess(row: WorkspaceRowShowResponse): void {
      toast.success(m.rows_related_row_create_dialog_record_created(), {
        description: m.rows_related_row_create_dialog_related_record_created(),
      })
      onCreated(row)
      form.reset()
      close()
    },
    onError(error: unknown): void {
      handleApiError(error, {
        context:
          m.feedback_related_row_create_dialog_error_creating_related_record(),
        onFieldErrors: setRowFieldErrors(form),
      })
    },
  })

  async function onValid(value: CreateRowDefaultValue): Promise<void> {
    if (create.status === 'pending') return
    const currentVisibility = resolveConditionalVisibility(
      fields,
      conditionalConfig.data?.rules ?? [],
      value,
    )
    const values = omitHiddenConditionalValues(
      value,
      fields,
      currentVisibility.hiddenFieldIds,
    )
    const data = buildRowPayload(values, currentVisibility.visibleFields)
    await create.mutateAsync({ slug: table.slug, data })
  }

  const formValues = useWatch({ control: form.control })

  const conditionalVisibility = resolveConditionalVisibility(
    fields,
    conditionalConfig.data?.rules ?? [],
    formValues,
  )

  return (
    <React.Fragment>
      <SheetHeader>
        <SheetTitle>
          {m.rows_related_row_create_dialog_new_record({ name: table.name })}
        </SheetTitle>
        <SheetDescription className="sr-only">
          {m.rows_related_row_create_dialog_fill_fields_create_new_record({
            name: table.name,
          })}
        </SheetDescription>
      </SheetHeader>
      <ScrollArea className="min-h-0 flex-1">
        <form
          className="px-4"
          onSubmit={detached(form.handleSubmit(onValid))}
        >
          {conditionalConfig.status === 'pending' && (
            <div className="flex min-h-40 items-center justify-center">
              <Spinner className="opacity-50" />
            </div>
          )}

          {conditionalConfig.status !== 'pending' && (
            <FieldIdPrefixProvider value="related-row-">
              <section className="flex flex-wrap gap-4 p-1">
                {conditionalVisibility.visibleFields.map((rowField) => {
                  if (rowField.native || HIDDEN_IN_SUBFORM.has(rowField.type)) {
                    return null
                  }

                  return (
                    <RowFormFieldCell
                      key={rowField._id}
                      field={rowField}
                      control={form.control}
                      options={{
                        tableSlug: table.slug,
                        disabled: create.status === 'pending',
                      }}
                    />
                  )
                })}
              </section>
            </FieldIdPrefixProvider>
          )}
        </form>
      </ScrollArea>
      <SheetFooter>
        <Button
          type="button"
          disabled={create.status === 'pending' || isUploading}
          onClick={() => void form.handleSubmit(onValid)()}
        >
          {create.status === 'pending' && <Spinner data-icon="inline-start" />}
          {m.common_save()}
        </Button>
        <SheetClose
          render={
            <Button
              ref={closeRef}
              type="button"
              variant="outline"
            />
          }
        >
          {m.common_cancel()}
        </SheetClose>
      </SheetFooter>
    </React.Fragment>
  )
}

export function RelatedRowCreateDialog({
  table,
  onCreated,
  handle,
}: RelatedRowCreateDialogProps): React.JSX.Element {
  return (
    <Sheet
      modal={false}
      handle={handle}
    >
      <SheetContent
        side="right"
        showCloseButton={false}
        className="gap-0 p-0 sm:max-w-2xl"
      >
        <UploadingProvider>
          <RelatedRowCreateDialogContent
            table={table}
            onCreated={onCreated}
          />
        </UploadingProvider>
      </SheetContent>
    </Sheet>
  )
}
