import React from 'react'

import { Dialog, DialogContent } from '#/components/ui/dialog'
import type { DialogHandle } from '#/lib/dialog-handle'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

import { FileBatchContent } from './file-batch-content'
import type { FileBatchFolder } from './file-batch-content'

type FileBatchDialogProps = {
  /**
   * Who opens the modal: the `createDialogHandle` from `lib/dialog-handle.ts`, which
   * explains why a `ref.click()` on a trigger would not open it here.
   */
  readonly handle: DialogHandle
  readonly slug: string
  readonly table: WorkspaceTableShowResponse
  /** The batch files. They change on every drop; see the caller `key`. */
  readonly files: Array<File>
  /** The folder open on the Documents layout, when there is one. */
  readonly folder?: FileBatchFolder | null
}

/**
 * The file batch modal.
 *
 * **No trigger**, and it is the justified exception to the `dialog-pattern`
 * trigger-forward: the gesture that opens it is the drag or the file picker, not
 * a click. The caller keeps `{ files, nonce }` and passes `key={nonce}` — the
 * content remounts on every new batch and reinitializes by itself.
 */
export function FileBatchDialog({
  handle,
  slug,
  table,
  files,
  folder,
}: FileBatchDialogProps): React.JSX.Element {
  return (
    <Dialog handle={handle}>
      {/* `sm:max-w-sm` is the `DialogContent` default and does not fit a list;
          `max-h` and the inner scroll do not exist there either. */}
      <DialogContent className="flex max-h-[85dvh] flex-col sm:max-w-2xl">
        <FileBatchContent
          slug={slug}
          table={table}
          files={files}
          folder={folder}
        />
      </DialogContent>
    </Dialog>
  )
}
