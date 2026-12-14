import React from 'react'
import { useForm } from 'react-hook-form'

import { RowFormFieldCell } from '#/components/common/dynamic-field/render-row-form-field'
import {
  UploadingProvider,
  useIsUploading,
} from '#/components/common/uploading-context'
import { Button } from '#/components/ui/button'
import { FieldGroup } from '#/components/ui/field'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#/components/ui/sheet'
import { Spinner } from '#/components/ui/spinner'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import {
  useGroupRowCreateMutation,
  useGroupRowUpdateMutation,
} from '#/integrations/tanstack-query/mutations/row'
import { detached } from '#/lib/detached'
import { isFieldShownInContext } from '#/lib/permission'
import { RowFormSchema } from '#/lib/row-form-schema'
import type { CreateRowDefaultValue } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  Merge,
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import {
  buildGroupRowDefaults,
  buildGroupRowPayload,
  groupRowWriteOptions,
} from './group-row-form-helpers'

type GroupRowFormDialogProps = Merge<
  React.ComponentProps<typeof SheetTrigger>,
  {
    readonly tableSlug: string
    readonly rowId: string
    readonly groupSlug: string
    readonly groupFields: ReadonlyArray<WorkspaceFieldShowResponse>
    readonly editItem?: WorkspaceRowShowResponse | null
  }
>

type GroupRowFormContentProps = {
  readonly tableSlug: string
  readonly rowId: string
  readonly groupSlug: string
  readonly groupFields: ReadonlyArray<WorkspaceFieldShowResponse>
  readonly editItem?: WorkspaceRowShowResponse | null
  readonly close: () => void
  readonly closeRef: React.RefObject<HTMLButtonElement | null>
}

export function GroupRowFormDialog({
  ref,
  handle,
  tableSlug,
  rowId,
  groupSlug,
  groupFields,
  editItem,
  ...rest
}: GroupRowFormDialogProps): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()

  return (
    <Sheet handle={handle}>
      <SheetTrigger
        {...rest}
        handle={handle}
        ref={ref}
      />
      <SheetContent
        data-slot="group-row-form-dialog"
        data-testid="group-row-form-dialog"
        side="right"
        className="sm:max-w-2xl w-full overflow-y-auto"
      >
        <UploadingProvider>
          <GroupRowFormDialogContent
            tableSlug={tableSlug}
            rowId={rowId}
            groupSlug={groupSlug}
            groupFields={groupFields}
            editItem={editItem}
            close={close}
            closeRef={closeRef}
          />
        </UploadingProvider>
      </SheetContent>
    </Sheet>
  )
}

function GroupRowFormDialogContent({
  close,
  closeRef,
  tableSlug,
  rowId,
  groupSlug,
  groupFields,
  editItem,
}: GroupRowFormContentProps): React.JSX.Element {
  const isEdit = Boolean(editItem)
  const isUploading = useIsUploading()

  const visibleFields = groupFields.filter((f) =>
    isFieldShownInContext(f, 'form'),
  )

  const defaultValues = buildGroupRowDefaults(visibleFields, editItem)

  const create = useGroupRowCreateMutation(
    groupRowWriteOptions(m.rows_group_row_create_error(), {
      toast: [
        m.rows_group_row_created(),
        m.rows_group_row_created_description(),
      ],
      onSuccess: close,
    }),
  )

  const update = useGroupRowUpdateMutation(
    groupRowWriteOptions(m.rows_group_row_update_error(), {
      toast: [
        m.rows_group_row_updated(),
        m.rows_group_row_updated_description(),
      ],
      onSuccess: close,
    }),
  )

  const isPending = create.status === 'pending' || update.status === 'pending'

  const form = useForm<CreateRowDefaultValue>({
    defaultValues,
    resolver: RowFormSchema.resolver(visibleFields),
    mode: 'onTouched',
  })

  async function onValid(value: CreateRowDefaultValue): Promise<void> {
    if (isPending) return
    const payload = buildGroupRowPayload(value, visibleFields)

    if (isEdit && editItem) {
      await update.mutateAsync({
        tableSlug,
        rowId,
        groupSlug,
        itemId: editItem._id,
        data: payload,
      })
    } else {
      await create.mutateAsync({
        tableSlug,
        rowId,
        groupSlug,
        data: payload,
      })
    }
  }

  return (
    <React.Fragment>
      <SheetHeader>
        <SheetTitle>
          {isEdit && m.rows_group_row_form_dialog_edit_item()}
          {!isEdit && m.rows_group_row_form_dialog_add_item()}
        </SheetTitle>
        <SheetDescription className="sr-only">
          {m.rows_group_row_form_dialog_fill_fields_group_item()}
        </SheetDescription>
      </SheetHeader>

      <form
        className="px-4"
        onSubmit={detached(form.handleSubmit(onValid))}
      >
        <FieldGroup className="flex-row flex-wrap gap-4">
          {visibleFields.map((field) => (
            <RowFormFieldCell
              key={field._id}
              field={field}
              control={form.control}
              options={{
                tableSlug,
                groupSlug,
                relationship: true,
              }}
            />
          ))}
        </FieldGroup>
      </form>

      <SheetFooter>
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
        <Button
          type="button"
          data-testid="group-row-submit-btn"
          disabled={form.formState.isSubmitting || isPending || isUploading}
          onClick={() => void form.handleSubmit(onValid)()}
        >
          {isPending && <Spinner data-icon="inline-start" />}
          <span>
            {isEdit && m.common_save()}
            {!isEdit && m.common_create()}
          </span>
        </Button>
      </SheetFooter>
    </React.Fragment>
  )
}
