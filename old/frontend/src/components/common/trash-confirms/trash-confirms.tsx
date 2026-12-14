import type React from 'react'

import {
  ConfirmDialog,
  ConfirmDialogCancel,
  ConfirmDialogConfirm,
  ConfirmDialogFooter,
} from '#/components/common/confirm-dialog'
import {
  PermanentDeleteCancel,
  PermanentDeleteChallenge,
  PermanentDeleteConfirm,
  PermanentDeleteConfirmDialog,
  PermanentDeleteFooter,
  PermanentDeleteWarning,
} from '#/components/common/permanent-delete-confirm-dialog'
import { m } from '#/paraglide/messages.js'

import type { TrashTarget } from './use-trash-targets'

/**
 * The three row confirmations of a list with trash. Compound **without
 * context**: each part is independent (own target, handle and mutation), and
 * there is no state to share among them (frontend.md §6.1). The target comes from
 * `useTrashTargets`; the header text belongs to the caller, through `children`,
 * which receives the target record.
 *
 * The footer is the same in the three lists and lives here; the mutation and the
 * `testId` (which e2e locates) still belong to the caller.
 */
type TrashConfirmPartProps<T> = {
  readonly target: TrashTarget<T>
  readonly isPending: boolean
  /** Fires the target mutation and closes on success (`{ onSuccess: close }`). */
  readonly onConfirm: (item: T, close: () => void) => void
  readonly testId: string
  /** The target header (`ConfirmDialogHeader`/`PermanentDeleteHeader`). */
  readonly children: (item: T) => React.ReactNode
}

/** Send to the trash. */
export function TrashConfirmsTrash<T>({
  target,
  isPending,
  onConfirm,
  testId,
  children,
}: TrashConfirmPartProps<T>): React.JSX.Element | null {
  const current = target.target
  if (!current) return null

  return (
    <ConfirmDialog
      key={`trash-${current.nonce}`}
      handle={target.handle}
      isPending={isPending}
      onConfirm={(close) => onConfirm(current.item, close)}
      testId={testId}
    >
      {children(current.item)}
      <ConfirmDialogFooter>
        <ConfirmDialogCancel />
        <ConfirmDialogConfirm>{m.common_move_to_trash()}</ConfirmDialogConfirm>
      </ConfirmDialogFooter>
    </ConfirmDialog>
  )
}

/** Restore from the trash: not destructive. */
export function TrashConfirmsRestore<T>({
  target,
  isPending,
  onConfirm,
  testId,
  children,
}: TrashConfirmPartProps<T>): React.JSX.Element | null {
  const current = target.target
  if (!current) return null

  return (
    <ConfirmDialog
      key={`restore-${current.nonce}`}
      handle={target.handle}
      destructive={false}
      isPending={isPending}
      onConfirm={(close) => onConfirm(current.item, close)}
      testId={testId}
    >
      {children(current.item)}
      <ConfirmDialogFooter>
        <ConfirmDialogCancel />
        <ConfirmDialogConfirm>{m.common_restore()}</ConfirmDialogConfirm>
      </ConfirmDialogFooter>
    </ConfirmDialog>
  )
}

/** Delete permanently: the warning and the challenge of `PermanentDeleteConfirmDialog`. */
export function TrashConfirmsDelete<T>({
  target,
  isPending,
  onConfirm,
  testId,
  children,
}: TrashConfirmPartProps<T>): React.JSX.Element | null {
  const current = target.target
  if (!current) return null

  return (
    <PermanentDeleteConfirmDialog
      key={`delete-${current.nonce}`}
      handle={target.handle}
      itemsCount={1}
      isPending={isPending}
      onConfirm={(close) => onConfirm(current.item, close)}
      testId={testId}
    >
      {children(current.item)}
      <PermanentDeleteWarning />
      <PermanentDeleteChallenge />
      <PermanentDeleteFooter>
        <PermanentDeleteCancel />
        <PermanentDeleteConfirm>
          {m.common_delete_permanently()}
        </PermanentDeleteConfirm>
      </PermanentDeleteFooter>
    </PermanentDeleteConfirmDialog>
  )
}
