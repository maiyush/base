import { zodResolver } from '@hookform/resolvers/zod'
import { DownloadIcon } from '@phosphor-icons/react'
import * as React from 'react'
import { useForm, useWatch } from 'react-hook-form'

import { FieldText } from '#/components/common/dynamic-table'
import { SubmitButton } from '#/components/common/submit-button'
import { TreeList } from '#/components/common/tree-editor'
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
import { ScrollArea } from '#/components/ui/scroll-area'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { FieldIdPrefixProvider } from '#/integrations/react-hook-form/use-field-validation'
import { detached } from '#/lib/detached'
import type { DialogHandle } from '#/lib/dialog-handle'
import { downloadStorage, getStorageInlineUrl } from '#/lib/storage-url'
import { convertCategoriesToTreeNodes } from '#/lib/table'
import { messages } from '#/lib/validator-messages'
import { m } from '#/paraglide/messages.js'
import type { Category, WorkspaceFileShowResponse } from '@lowcodejs/shared'

import type { FilesFolderNameValues } from './files-folder-dialogs'
import { FilesFolderNameFormValidator } from './files-folder-dialogs'
import { canPreview, fileKind } from './files-layout'

// ── Preview ─────────────────────────────────────────────────────────────

type FilesPreviewDialogProps = {
  readonly handle: DialogHandle
  readonly title: string
  readonly storage: WorkspaceFileShowResponse | null
}

/** The file in the browser itself; what it does not draw, it downloads. */
export function FilesPreviewDialog({
  handle,
  title,
  storage,
}: FilesPreviewDialogProps): React.JSX.Element {
  return (
    <Dialog handle={handle}>
      <DialogContent
        className="sm:max-w-4xl"
        data-testid="files-preview-dialog"
      >
        <DialogHeader>
          <DialogTitle className="truncate">{title}</DialogTitle>
          <DialogDescription>
            {storage?.originalName ?? m.tables_files_no_file()}
          </DialogDescription>
        </DialogHeader>
        <div className="px-4 py-4">
          {storage && <FilePreview storage={storage} />}
          {!storage && (
            <p className="text-sm text-muted-foreground">
              {m.tables_files_item_without_file()}
            </p>
          )}
        </div>
        <DialogFooter>
          {storage && (
            <Button
              type="button"
              onClick={() => void downloadStorage(storage)}
            >
              <DownloadIcon data-icon="inline-start" />
              {m.common_download()}
            </Button>
          )}
          <DialogClose render={<Button variant="outline" />}>
            {m.common_close()}
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function FilePreview({
  storage,
}: {
  readonly storage: WorkspaceFileShowResponse
}): React.JSX.Element {
  const kind = fileKind(storage.mimetype)
  const url = getStorageInlineUrl(storage)

  if (!canPreview(kind)) {
    return (
      <p className="text-sm text-muted-foreground">
        {m.tables_files_no_preview()}
      </p>
    )
  }
  if (kind === 'image') {
    return (
      <img
        src={url}
        alt={storage.originalName}
        className="mx-auto max-h-[70dvh] w-auto rounded-md object-contain"
      />
    )
  }
  // PDF, video and audio: the browser's own viewer, in the frame.
  return (
    <iframe
      src={url}
      title={storage.originalName}
      className="h-[70dvh] w-full rounded-md border"
    />
  )
}

// ── Rename ──────────────────────────────────────────────────────────────

type FilesRenameDialogProps = {
  readonly handle: DialogHandle
  readonly name: string
  readonly isPending: boolean
  readonly onValid: (name: string) => Promise<void>
}

/** Rename the item: writes the field that names it. */
export function FilesRenameDialog({
  handle,
  ...props
}: FilesRenameDialogProps): React.JSX.Element {
  return (
    <Dialog handle={handle}>
      <DialogContent
        className="sm:max-w-md"
        data-testid="files-rename-dialog"
      >
        <FilesRenameForm {...props} />
      </DialogContent>
    </Dialog>
  )
}

function FilesRenameForm({
  name,
  isPending,
  onValid,
}: Omit<FilesRenameDialogProps, 'handle'>): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()
  const form = useForm<FilesFolderNameValues>({
    resolver: zodResolver(FilesFolderNameFormValidator, {
      error: messages.error,
    }),
    defaultValues: { label: name },
    mode: 'onTouched',
  })
  const label = useWatch({ control: form.control, name: 'label' })

  async function handleValid(values: FilesFolderNameValues): Promise<void> {
    await onValid(values.label.trim())
    close()
  }

  return (
    <form onSubmit={detached(form.handleSubmit(handleValid))}>
      <DialogHeader>
        <DialogTitle>{m.tables_files_rename()}</DialogTitle>
        <DialogDescription>
          {m.tables_files_rename_description({ name })}
        </DialogDescription>
      </DialogHeader>
      <div className="grid flex-1 auto-rows-min gap-6 px-4 py-4">
        <FieldIdPrefixProvider value="files-rename-">
          <FieldGroup>
            <AppField
              name="label"
              control={form.control}
            >
              <FieldText
                slot="files-rename-label"
                label={m.common_name()}
              />
            </AppField>
          </FieldGroup>
        </FieldIdPrefixProvider>
      </div>
      <DialogFooter>
        <SubmitButton
          pending={isPending}
          disabled={!label.trim()}
        >
          <span>{m.common_save()}</span>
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

// ── Move to / Copy to ──────────────────────────────────────────────────

export type FolderPickMode = 'move' | 'copy'

const PICK_TEXT = {
  move: (): { title: string; description: string; action: string } => ({
    title: m.tables_files_move_to(),
    description: m.tables_files_move_to_description(),
    action: m.tables_files_move(),
  }),
  copy: (): { title: string; description: string; action: string } => ({
    title: m.tables_files_copy_to(),
    description: m.tables_files_copy_to_description(),
    action: m.tables_files_copy(),
  }),
} satisfies Record<
  FolderPickMode,
  () => { title: string; description: string; action: string }
>

type FilesFolderPickDialogProps = {
  readonly handle: DialogHandle
  readonly mode: FolderPickMode
  readonly tree: ReadonlyArray<Category>
  readonly isPending: boolean
  readonly onConfirm: (folderId: string, close: () => void) => void
}

/** The target folder of "Mover para" and "Copiar para". */
export function FilesFolderPickDialog({
  handle,
  ...props
}: FilesFolderPickDialogProps): React.JSX.Element {
  return (
    <Dialog handle={handle}>
      <DialogContent
        className="sm:max-w-md"
        data-testid="files-folder-pick-dialog"
      >
        <FilesFolderPickBody {...props} />
      </DialogContent>
    </Dialog>
  )
}

function FilesFolderPickBody({
  mode,
  tree,
  isPending,
  onConfirm,
}: Omit<FilesFolderPickDialogProps, 'handle'>): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()
  const [folderId, setFolderId] = React.useState<string | null>(null)
  const text = PICK_TEXT[mode]()
  const nodes = React.useMemo(
    () => convertCategoriesToTreeNodes([...tree]),
    [tree],
  )

  return (
    <React.Fragment>
      <DialogHeader>
        <DialogTitle>{text.title}</DialogTitle>
        <DialogDescription>{text.description}</DialogDescription>
      </DialogHeader>
      <ScrollArea className="max-h-80 px-4 py-2">
        {tree.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {m.tables_files_no_folders_yet()}
          </p>
        )}
        <TreeList
          aria-label={m.tables_files_target_folder()}
          data={nodes}
          selectedIds={(folderId && [folderId]) || []}
          onSelectionChange={(ids) => setFolderId(ids.at(-1) ?? null)}
        />
      </ScrollArea>
      <DialogFooter>
        <Button
          type="button"
          disabled={!folderId || isPending}
          data-testid="files-folder-pick-confirm"
          onClick={() => {
            if (folderId) onConfirm(folderId, close)
          }}
        >
          {text.action}
        </Button>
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
    </React.Fragment>
  )
}
