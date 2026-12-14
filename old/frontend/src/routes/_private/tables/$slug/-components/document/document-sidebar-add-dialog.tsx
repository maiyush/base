import { zodResolver } from '@hookform/resolvers/zod'
import * as React from 'react'
import { useForm, useWatch } from 'react-hook-form'

import { FieldText } from '#/components/common/dynamic-table'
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
import { FieldGroup } from '#/components/ui/field'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { FieldIdPrefixProvider } from '#/integrations/react-hook-form/use-field-validation'
import { detached } from '#/lib/detached'
import type { DialogHandle } from '#/lib/dialog-handle'
import { messages } from '#/lib/validator-messages'
import { m } from '#/paraglide/messages.js'
import type { Infer, Merge } from '@lowcodejs/shared'
import { WorkspaceFieldAddCategoryValidator } from '@lowcodejs/shared'

/**
 * Sidebar section of the document view: it becomes a category, so the label is
 * the `WorkspaceFieldAddCategoryValidator` one.
 */
export const DocumentSidebarFormValidator =
  WorkspaceFieldAddCategoryValidator.shape.body.pick({ label: true })

export type DocumentSidebarAddValues = Infer<
  typeof DocumentSidebarFormValidator
>

type DocumentSidebarAddContentProps = {
  readonly onValid: (values: DocumentSidebarAddValues) => void | Promise<void>
  readonly parentLabel: string | null
  readonly isPending: boolean
}

type DocumentSidebarAddProps = Merge<
  Merge<
    Omit<React.ComponentProps<typeof DialogTrigger>, 'form'>,
    DocumentSidebarAddContentProps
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

export function DocumentSidebarAddDialog({
  onValid,
  ref,
  handle,
  parentLabel,
  isPending,
  ...rest
}: DocumentSidebarAddProps): React.JSX.Element {
  return (
    <Dialog handle={handle}>
      {/* Opened through `handle`: no trigger to render. */}
      {!handle && (
        <DialogTrigger
          {...rest}
          ref={ref}
        />
      )}
      <DialogContent
        className="sm:max-w-md"
        data-slot="document-sidebar-add-dialog"
        data-testid="document-add-dialog"
      >
        {/* Inner part mounted only when open: the form resets itself on close. */}
        <DocumentSidebarAddForm
          onValid={onValid}
          parentLabel={parentLabel}
          isPending={isPending}
        />
      </DialogContent>
    </Dialog>
  )
}

function DocumentSidebarAddForm({
  onValid,
  parentLabel,
  isPending,
}: DocumentSidebarAddContentProps): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()
  const form = useForm<DocumentSidebarAddValues>({
    resolver: zodResolver(DocumentSidebarFormValidator, {
      error: messages.error,
    }),
    defaultValues: { label: '' },
    mode: 'onTouched',
  })

  async function handleValid(values: DocumentSidebarAddValues): Promise<void> {
    // An error keeps the dialog open; the mutation toast is what reports it.
    await onValid(values)
    close()
  }

  const label = useWatch({ control: form.control, name: 'label' })

  return (
    <form onSubmit={detached(form.handleSubmit(handleValid))}>
      <DialogHeader>
        <DialogTitle>
          {m.views_document_sidebar_add_dialog_new_section()}
        </DialogTitle>
        <DialogDescription>
          {parentLabel &&
            m.views_document_sidebar_add_dialog_create_section_inside({
              parentLabel,
            })}
          {!parentLabel &&
            m.views_document_sidebar_add_dialog_create_section_root()}
        </DialogDescription>
      </DialogHeader>
      <div className="grid flex-1 auto-rows-min gap-6">
        {/* The prefix makes the field `id` (`document-add-label`). */}
        <FieldIdPrefixProvider value="document-add-">
          <FieldGroup>
            <AppField
              name="label"
              control={form.control}
            >
              <FieldText
                slot="document-add-label"
                label={m.common_name()}
                placeholder={m.views_document_sidebar_add_dialog_section_name()}
              />
            </AppField>
          </FieldGroup>
        </FieldIdPrefixProvider>
      </div>
      <DialogFooter>
        <SubmitButton
          data-testid="document-add-btn"
          pending={isPending}
          disabled={!label.trim()}
        >
          <span>{m.common_create()}</span>
        </SubmitButton>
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
      </DialogFooter>
    </form>
  )
}
