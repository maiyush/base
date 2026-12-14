import React from 'react'

import { Dialog, DialogContent, DialogTrigger } from '#/components/ui/dialog'
import type { DialogHandle } from '#/lib/dialog-handle'
import { keepOpenOnPressIn } from '#/lib/dialog-handle'
import type { Merge, WorkspaceRowShowResponse } from '@lowcodejs/shared'

import { KanbanRowDialogBody } from './kanban-row-dialog-body'
import type { KanbanRowDialogBodyProps } from './kanban-row-dialog-types'

type KanbanRowDialogProps = Merge<
  React.ComponentProps<typeof DialogTrigger>,
  // `Omit` before `Merge` because `Merge` intersects a conflicting key instead
  // of overriding: without it `row` would become `Row & (Row | null)`, that is
  // `Row`, and the caller could not pass `null`.
  Merge<
    Omit<KanbanRowDialogBodyProps, 'row'>,
    {
      readonly row: WorkspaceRowShowResponse | null
      /**
       * Who opens it, when there is no user click (board card, gantt
       * bar). With a handle there is no trigger in the tree: the empty button opened by
       * `ref.click()` stayed in the DOM without a name. See `lib/dialog-handle`.
       */
      readonly handle?: DialogHandle
    }
  >
>

/**
 * Without `handle`, the trigger ALWAYS renders (trigger-forward); with `handle`,
 * what opens it is `handle.open(null)` and there is no trigger. The body is an inner component mounted inside `DialogContent`, which
 * Base UI unmounts on close: its state resets itself, which removes the need for the
 * `key={nonce}` the caller used to force a remount.
 */
export function KanbanRowDialog({
  row,
  ref,
  handle,
  onRowUpdated,
  onRowDuplicated,
  onRowDeleted,
  tableSlug,
  table,
  fields,
  initialEditTarget,
  ...rest
}: KanbanRowDialogProps): React.JSX.Element {
  return (
    <Dialog
      modal={false}
      handle={handle}
      // Clicking the mention popup is an "outside" click for the Dialog. Without canceling, the
      // Dialog closes mid-mention and takes the form with it.
      onOpenChange={keepOpenOnPressIn('[data-slot="mention-popup-root"]')}
    >
      {!handle && (
        <DialogTrigger
          {...rest}
          ref={ref}
        />
      )}
      <DialogContent
        data-slot="kanban-row-dialog"
        data-testid="kanban-row-dialog"
        className="h-dialog max-w-dialog-full overflow-hidden p-0 max-sm:h-dvh max-sm:max-h-dvh max-sm:max-w-full max-sm:rounded-none sm:w-[min(75vw,1000px)] sm:max-w-300 lg:max-w-350"
      >
        {/* Card `key`: another card remounts the body and all the local state
            (edit, attachment uploading, comment) starts over, with no effect resetting
            field by field (react.dev/learn/you-might-not-need-an-effect). */}
        {row && (
          <KanbanRowDialogBody
            key={row._id}
            row={row}
            onRowUpdated={onRowUpdated}
            onRowDuplicated={onRowDuplicated}
            onRowDeleted={onRowDeleted}
            tableSlug={tableSlug}
            table={table}
            fields={fields}
            initialEditTarget={initialEditTarget}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
