import { ArchiveBoxIcon, TrashIcon, XIcon } from '@phosphor-icons/react'
import type { RowData, Table } from '@tanstack/react-table'
import * as React from 'react'

import {
  ConfirmDialog,
  ConfirmDialogCancel,
  ConfirmDialogConfirm,
  ConfirmDialogDescription,
  ConfirmDialogFooter,
  ConfirmDialogHeader,
  ConfirmDialogTitle,
  createConfirmHandle,
} from '#/components/common/confirm-dialog'
import {
  PermanentDeleteCancel,
  PermanentDeleteChallenge,
  PermanentDeleteConfirm,
  PermanentDeleteConfirmDialog,
  PermanentDeleteDescription,
  PermanentDeleteFooter,
  PermanentDeleteHeader,
  PermanentDeleteTitle,
  PermanentDeleteWarning,
} from '#/components/common/permanent-delete-confirm-dialog'
import { Button } from '#/components/ui/button'
import { cn } from '#/lib/cn'
import type { DataTableFeatures } from '#/lib/data-table-features'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

import {
  BulkActionBarProvider,
  useBulkActionBarContext,
} from './bulk-archive-context'

export type BulkActionBarProps = Merge<
  React.ComponentProps<'div'>,
  {
    readonly selectedCount: number
    readonly isTrashView: boolean
    readonly canDelete: boolean
    readonly onClear: () => void
    /** The actions on the right. */
    readonly children: React.ReactNode
  }
>

/**
 * The bar that shows with selected rows.
 *
 * Composed in the **actions**: each one is a part, and it decides itself whether it shows —
 * `BulkActionBarTrash` disappears in the trash, `BulkActionBarDelete` disappears without
 * `canDelete`. Before, this was an `extraActions?: React.ReactNode` plus a
 * chain of `&&` repeated on each screen.
 *
 * The count and the "clear selection" stay at the root, and do not become parts: they are the
 * two fixed ends of the bar, and simple-hub `TableSelectionBar` — the same
 * piece there — solves it the same way.
 */
export function BulkActionBar({
  selectedCount,
  isTrashView,
  canDelete,
  onClear,
  className,
  children,
  ...rest
}: BulkActionBarProps): React.JSX.Element {
  const value = { selectedCount, isTrashView, canDelete }

  const label = m.kit_bulk_archive_selected_items({ count: selectedCount })

  return (
    <div
      data-slot="bulk-action-bar"
      className={cn(
        'sticky bottom-4 z-sticky mx-auto flex w-full max-w-3xl items-center justify-between gap-3 rounded-md border bg-background p-3 shadow-md',
        className,
      )}
      {...rest}
    >
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onClear}
          aria-label={m.common_clear_selection()}
        >
          <XIcon />
        </Button>
        <span className="text-sm font-medium">{label}</span>
      </div>

      <div
        data-slot="bulk-action-bar-actions"
        className="flex items-center gap-2"
      >
        <BulkActionBarProvider value={value}>{children}</BulkActionBarProvider>
      </div>
    </div>
  )
}

type ActionProps = Merge<
  React.ComponentProps<typeof Button>,
  { readonly children?: React.ReactNode }
>

/** Disappears in the trash: there what exists is restore. */
export function BulkActionBarTrash({
  children = m.common_move_to_trash(),
  ...rest
}: ActionProps): React.JSX.Element | null {
  const { isTrashView } = useBulkActionBarContext('BulkActionBarTrash')
  if (isTrashView) return null

  return (
    <Button
      data-slot="bulk-action-bar-trash"
      type="button"
      variant="outline"
      {...rest}
    >
      <TrashIcon data-icon="inline-start" />
      <span>{children}</span>
    </Button>
  )
}

/** Only shows in the trash. */
export function BulkActionBarRestore({
  children = m.common_restore(),
  ...rest
}: ActionProps): React.JSX.Element | null {
  const { isTrashView } = useBulkActionBarContext('BulkActionBarRestore')
  if (!isTrashView) return null

  return (
    <Button
      data-slot="bulk-action-bar-restore"
      type="button"
      variant="outline"
      {...rest}
    >
      <ArchiveBoxIcon data-icon="inline-start" />
      <span>{children}</span>
    </Button>
  )
}

/** Only in the trash, and only for whoever can delete permanently. */
export function BulkActionBarDelete({
  children = m.common_delete_permanently(),
  ...rest
}: ActionProps): React.JSX.Element | null {
  const { isTrashView, canDelete } = useBulkActionBarContext(
    'BulkActionBarDelete',
  )
  if (!isTrashView) return null
  if (!canDelete) return null

  return (
    <Button
      data-slot="bulk-action-bar-delete"
      type="button"
      variant="destructive"
      {...rest}
    >
      <TrashIcon data-icon="inline-start" />
      <span>{children}</span>
    </Button>
  )
}

/**
 * What only one screen has (bulk change status, for example).
 *
 * Disappears in the trash, like the other active list actions — it was what the
 * `{!isTrashView && props.extraActions}` did.
 */
export function BulkActionBarExtra({
  children,
}: {
  readonly children: React.ReactNode
}): React.ReactNode {
  const { isTrashView } = useBulkActionBarContext('BulkActionBarExtra')
  if (isTrashView) return null
  return children
}

type BulkIdsMutation = {
  readonly isPending: boolean
  readonly mutate: (
    payload: { readonly ids: Array<string> },
    options: { readonly onSuccess: () => void },
  ) => void
}

export type BulkTrashActionsProps<TData extends RowData> = {
  readonly table: Table<DataTableFeatures, TData>
  readonly isTrashView: boolean
  readonly canDelete: boolean
  /** Plural in the dialogs text: "menus", "grupos", "usuários". */
  readonly noun: string
  /** Middle part of the test-ids: `bulk-trash-${testIdNoun}-dialog`. */
  readonly testIdNoun: string
  readonly trash: BulkIdsMutation
  readonly restore: BulkIdsMutation
  readonly remove: BulkIdsMutation
  /** Actions of this screen only (`BulkActionBarExtra`). */
  readonly children?: React.ReactNode
}

/**
 * The bulk bar plus the three confirmations (trash, restore, delete
 * permanently) that `/menus`, `/groups` and `/users` repeated. The confirmations open through a
 * handle (no bare trigger in the DOM) and stay outside the bar, to close with
 * animation when the selection resets; success closes and clears the selection.
 */
export function BulkTrashActions<TData extends RowData>({
  table,
  isTrashView,
  canDelete,
  noun,
  testIdNoun,
  trash,
  restore,
  remove,
  children,
}: BulkTrashActionsProps<TData>): React.JSX.Element {
  const [trashHandle] = React.useState(createConfirmHandle)
  const [restoreHandle] = React.useState(createConfirmHandle)
  const [deleteHandle] = React.useState(createConfirmHandle)

  const selectedRows = table.getSelectedRowModel().rows
  const selectedCount = selectedRows.length
  const ids = selectedRows.map((r) => r.id)

  function run(mutation: BulkIdsMutation, close: () => void): void {
    mutation.mutate(
      { ids },
      {
        onSuccess: () => {
          table.resetRowSelection()
          close()
        },
      },
    )
  }

  return (
    <>
      {selectedCount > 0 && (
        <BulkActionBar
          selectedCount={selectedCount}
          isTrashView={isTrashView}
          canDelete={canDelete}
          onClear={() => table.resetRowSelection()}
        >
          {children}
          <BulkActionBarTrash
            disabled={trash.isPending}
            onClick={() => trashHandle.open(null)}
          />
          <BulkActionBarRestore
            disabled={restore.isPending}
            onClick={() => restoreHandle.open(null)}
          />
          <BulkActionBarDelete onClick={() => deleteHandle.open(null)} />
        </BulkActionBar>
      )}

      <ConfirmDialog
        handle={trashHandle}
        isPending={trash.isPending}
        onConfirm={(close) => run(trash, close)}
        testId={`bulk-trash-${testIdNoun}-dialog`}
      >
        <ConfirmDialogHeader>
          <ConfirmDialogTitle>
            {m.kit_bulk_archive_move_trash({ noun })}
          </ConfirmDialogTitle>
          <ConfirmDialogDescription>
            {m.kit_bulk_archive_selected_moved_trash({ noun })}
          </ConfirmDialogDescription>
        </ConfirmDialogHeader>
        <ConfirmDialogFooter>
          <ConfirmDialogCancel />
          <ConfirmDialogConfirm>
            {m.common_move_to_trash()}
          </ConfirmDialogConfirm>
        </ConfirmDialogFooter>
      </ConfirmDialog>

      <ConfirmDialog
        handle={restoreHandle}
        destructive={false}
        isPending={restore.isPending}
        onConfirm={(close) => run(restore, close)}
        testId={`bulk-restore-${testIdNoun}-dialog`}
      >
        <ConfirmDialogHeader>
          <ConfirmDialogTitle>
            {m.kit_bulk_archive_restore_trash({ noun })}
          </ConfirmDialogTitle>
          <ConfirmDialogDescription>
            {m.kit_bulk_archive_selected_restored_trash({ noun })}
          </ConfirmDialogDescription>
        </ConfirmDialogHeader>
        <ConfirmDialogFooter>
          <ConfirmDialogCancel />
          <ConfirmDialogConfirm>{m.common_restore()}</ConfirmDialogConfirm>
        </ConfirmDialogFooter>
      </ConfirmDialog>

      <PermanentDeleteConfirmDialog
        handle={deleteHandle}
        itemsCount={selectedCount}
        isPending={remove.isPending}
        onConfirm={(close) => run(remove, close)}
        testId={`bulk-delete-${testIdNoun}-dialog`}
      >
        <PermanentDeleteHeader>
          <PermanentDeleteTitle>
            {m.kit_bulk_archive_delete_permanently({ noun })}
          </PermanentDeleteTitle>
          <PermanentDeleteDescription>
            {m.kit_bulk_archive_action_irreversible_selected_permanently_deleted(
              { noun },
            )}
          </PermanentDeleteDescription>
        </PermanentDeleteHeader>
        <PermanentDeleteWarning />
        <PermanentDeleteChallenge />
        <PermanentDeleteFooter>
          <PermanentDeleteCancel />
          <PermanentDeleteConfirm>
            {m.common_delete_permanently()}
          </PermanentDeleteConfirm>
        </PermanentDeleteFooter>
      </PermanentDeleteConfirmDialog>
    </>
  )
}
