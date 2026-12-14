import React from 'react'
import { useForm } from 'react-hook-form'

import { RowFormFieldCell } from '#/components/common/dynamic-field/render-row-form-field'
import {
  UploadingProvider,
  useIsUploading,
} from '#/components/common/uploading-context'
import { Button } from '#/components/ui/button'
import { FieldGroup } from '#/components/ui/field'
import { ScrollArea } from '#/components/ui/scroll-area'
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
import type { HTTPError } from '#/integrations/tanstack-query/http'
import {
  useTableRowCreateMutation,
  useTableRowUpdateMutation,
} from '#/integrations/tanstack-query/mutations/row'
import { handleApiError } from '#/lib/handle-api-error'
import { RowFormSchema } from '#/lib/row-form-schema'
import type { CreateRowDefaultValue } from '#/lib/table'
import {
  buildCreateRowDefaultValues,
  buildRowPayload,
  buildUpdateRowDefaultValues,
} from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  Merge,
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { getRelatedFormFields, useLinkCreate } from './relationship-rows-inline'

type RelationshipItemContentProps = {
  readonly relatedTable: WorkspaceTableShowResponse
  readonly parentTableSlug: string
  readonly relationshipId: string
  readonly side: 'source' | 'target'
  readonly recordId: string
  readonly editRow: WorkspaceRowShowResponse | null
  readonly onChanged: () => void
  readonly close: () => void
  readonly closeRef: React.RefObject<HTMLButtonElement | null>
}

type RelationshipItemSheetProps = Merge<
  React.ComponentProps<typeof SheetTrigger>,
  Omit<RelationshipItemContentProps, 'close' | 'closeRef'>
>

export function RelationshipItemSheet({
  ref,
  handle,
  relatedTable,
  parentTableSlug,
  relationshipId,
  side,
  recordId,
  editRow,
  onChanged,
  ...rest
}: RelationshipItemSheetProps): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()

  return (
    <Sheet handle={handle}>
      <SheetTrigger
        {...rest}
        handle={handle}
        ref={ref}
      />
      <SheetContent
        data-slot="relationship-item-sheet"
        side="right"
        className="sm:max-w-2xl gap-0 p-0"
      >
        <UploadingProvider>
          <RelationshipItemSheetContent
            relatedTable={relatedTable}
            parentTableSlug={parentTableSlug}
            relationshipId={relationshipId}
            side={side}
            recordId={recordId}
            editRow={editRow}
            onChanged={onChanged}
            close={close}
            closeRef={closeRef}
          />
        </UploadingProvider>
      </SheetContent>
    </Sheet>
  )
}

function RelationshipItemSheetContent({
  close,
  closeRef,
  relatedTable,
  parentTableSlug,
  relationshipId,
  side,
  recordId,
  editRow,
  onChanged,
}: RelationshipItemContentProps): React.JSX.Element {
  const isEdit = Boolean(editRow)
  const isUploading = useIsUploading()
  const otherTableSlug = relatedTable.slug

  const fields: Array<WorkspaceFieldShowResponse> =
    getRelatedFormFields(relatedTable)

  function computeDefaultValues(): CreateRowDefaultValue {
    if (editRow) return buildUpdateRowDefaultValues(editRow, fields)
    return buildCreateRowDefaultValues(fields)
  }
  const defaultValues = computeDefaultValues()

  const createLink = useLinkCreate(
    { tableSlug: parentTableSlug, relationshipId, side, recordId },
    onChanged,
  )

  const createRow = useTableRowCreateMutation({
    onError(error: HTTPError): void {
      handleApiError(error, {
        context:
          m.feedback_relationship_item_sheet_error_creating_related_record(),
      })
    },
  })

  const updateRow = useTableRowUpdateMutation({
    onError(error: HTTPError): void {
      handleApiError(error, {
        context:
          m.feedback_relationship_item_sheet_error_saving_related_record(),
      })
    },
  })

  const isPending =
    createRow.status === 'pending' ||
    updateRow.status === 'pending' ||
    createLink.status === 'pending'

  const form = useForm<CreateRowDefaultValue>({
    defaultValues,
    resolver: RowFormSchema.resolver(fields),
    mode: 'onTouched',
  })

  async function onValid(value: CreateRowDefaultValue): Promise<void> {
    if (isPending) return
    const payload = buildRowPayload(value, fields)
    // The mutations `onError` already notify; without the `catch` the
    // `mutateAsync` rejection went up from `handleSubmit` as an unhandled error and the sheet
    // stayed open without knowing it failed.
    try {
      if (editRow) {
        await updateRow.mutateAsync({
          slug: otherTableSlug,
          rowId: editRow._id,
          data: payload,
        })
        onChanged()
        close()
        return
      }
      const created = await createRow.mutateAsync({
        slug: otherTableSlug,
        data: payload,
      })
      await createLink.mutateAsync({ otherId: String(created._id) })
      close()
    } catch {
      // Already notified through `onError`; the sheet stays open to try again.
    }
  }

  return (
    <React.Fragment>
      <SheetHeader>
        <SheetTitle>
          {isEdit && m.fields_relationship_item_sheet_edit_item()}
          {!isEdit && m.fields_relationship_item_sheet_add_item()}
        </SheetTitle>
        <SheetDescription className="sr-only">
          {isEdit &&
            m.fields_relationship_item_sheet_form_edit_related_record()}
          {!isEdit &&
            m.fields_relationship_item_sheet_form_add_new_related_record()}
        </SheetDescription>
      </SheetHeader>

      <ScrollArea className="min-h-0 flex-1">
        <form
          className="px-4"
          onSubmit={(e: React.FormEvent<HTMLFormElement>): void => {
            e.preventDefault()
            void form.handleSubmit(onValid)()
          }}
        >
          <FieldGroup className="flex-row flex-wrap content-start gap-4">
            {fields.map((relatedField) => (
              <RowFormFieldCell
                key={relatedField._id}
                field={relatedField}
                control={form.control}
                options={{ tableSlug: otherTableSlug }}
              />
            ))}
          </FieldGroup>
        </form>
      </ScrollArea>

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
          disabled={isPending || isUploading}
          onClick={(): void => {
            void form.handleSubmit(onValid)()
          }}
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
