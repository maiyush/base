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
} from '#/components/ui/dialog'
import { FieldGroup } from '#/components/ui/field'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { FieldIdPrefixProvider } from '#/integrations/react-hook-form/use-field-validation'
import { detached } from '#/lib/detached'
import type { DialogHandle } from '#/lib/dialog-handle'
import { messages } from '#/lib/validator-messages'
import { m } from '#/paraglide/messages.js'
import type { Infer } from '@lowcodejs/shared'
import { WorkspaceFieldAddCategoryValidator } from '@lowcodejs/shared'

/**
 * The folder name: a folder is a category, so the label is the
 * `WorkspaceFieldAddCategoryValidator` one. The row dialogs reuse it.
 */
export const FilesFolderNameFormValidator =
  WorkspaceFieldAddCategoryValidator.shape.body.pick({ label: true })

export type FilesFolderNameValues = Infer<typeof FilesFolderNameFormValidator>

type FilesFolderCreateDialogProps = {
  /** Opens without a trigger: the request comes from the folder menu or "+ Nova Pasta". */
  readonly handle: DialogHandle
  readonly parentLabel: string | null
  readonly isPending: boolean
  readonly onValid: (values: FilesFolderNameValues) => Promise<void>
}

/** "Nova pasta" and "Nova subpasta": the name, and the folder is born last in its parent. */
export function FilesFolderCreateDialog({
  handle,
  ...props
}: FilesFolderCreateDialogProps): React.JSX.Element {
  return (
    <Dialog handle={handle}>
      <DialogContent
        className="sm:max-w-md"
        data-testid="files-folder-create-dialog"
      >
        {/* Inner part mounted only while open: the form resets itself on close. */}
        <FilesFolderCreateForm {...props} />
      </DialogContent>
    </Dialog>
  )
}

function FilesFolderCreateForm({
  parentLabel,
  isPending,
  onValid,
}: Omit<FilesFolderCreateDialogProps, 'handle'>): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()
  const form = useForm<FilesFolderNameValues>({
    resolver: zodResolver(FilesFolderNameFormValidator, {
      error: messages.error,
    }),
    defaultValues: { label: '' },
    mode: 'onTouched',
  })
  const label = useWatch({ control: form.control, name: 'label' })

  async function handleValid(values: FilesFolderNameValues): Promise<void> {
    // An error keeps the dialog open; the mutation toast reports it.
    await onValid(values)
    form.reset()
    close()
  }

  let title = m.tables_files_new_folder_title()
  let description = m.tables_files_new_folder_root_description()
  if (parentLabel) {
    title = m.tables_files_new_subfolder()
    description = m.tables_files_new_subfolder_description({
      label: parentLabel,
    })
  }

  return (
    <form onSubmit={detached(form.handleSubmit(handleValid))}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <div className="grid flex-1 auto-rows-min gap-6 px-4 py-4">
        <FieldIdPrefixProvider value="files-folder-">
          <FieldGroup>
            <AppField
              name="label"
              control={form.control}
            >
              <FieldText
                slot="files-folder-label"
                label={m.common_name()}
                placeholder={m.tables_files_folder_name_placeholder()}
              />
            </AppField>
          </FieldGroup>
        </FieldIdPrefixProvider>
      </div>
      <DialogFooter>
        <SubmitButton
          data-testid="files-folder-create-btn"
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

export type FilesFolderDetails = {
  readonly label: string
  readonly path: ReadonlyArray<string>
  readonly subfolders: number
}

type FilesFolderDetailsDialogProps = {
  readonly handle: DialogHandle
  readonly details: FilesFolderDetails | null
}

/** "Detalhes da pasta": path and subfolders, read only. */
export function FilesFolderDetailsDialog({
  handle,
  details,
}: FilesFolderDetailsDialogProps): React.JSX.Element {
  return (
    <Dialog handle={handle}>
      <DialogContent
        className="sm:max-w-md"
        data-testid="files-folder-details-dialog"
      >
        <DialogHeader>
          <DialogTitle>{details?.label ?? m.tables_files_folder()}</DialogTitle>
          <DialogDescription>
            {m.tables_files_folder_details_description()}
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 px-4 py-4 text-sm">
          <dt className="text-muted-foreground">{m.tables_files_path()}</dt>
          <dd className="break-words">{details?.path.join(' / ')}</dd>
          <dt className="text-muted-foreground">
            {m.tables_files_subfolders()}
          </dt>
          <dd>{details?.subfolders ?? 0}</dd>
        </dl>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            {m.common_close()}
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
