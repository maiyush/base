import { useNavigate } from '@tanstack/react-router'
import type React from 'react'
import { toast } from 'sonner'

import {
  ActionDialog,
  ActionDialogCancel,
  ActionDialogConfirm,
  ActionDialogDescription,
  ActionDialogFooter,
  ActionDialogHeader,
  ActionDialogTitle,
} from '#/components/common/action-dialog'
import type { ActionDialogProps } from '#/components/common/action-dialog'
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
import type { PermanentDeleteConfirmDialogProps } from '#/components/common/permanent-delete-confirm-dialog'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  useTableDeleteMutation,
  useTableRestoreMutation,
  useTableTrashMutation,
} from '#/integrations/tanstack-query/mutations/table'
import { handleApiError } from '#/lib/handle-api-error'
import { m } from '#/paraglide/messages.js'
import type { Merge, WorkspaceTableShowResponse } from '@lowcodejs/shared'

type TrashTableDialogProps = Merge<
  Omit<ActionDialogProps, 'config' | 'children'>,
  { readonly table: WorkspaceTableShowResponse }
>

/**
 * Send the table to the trash and go back to the list. The same alert in the row
 * menu (opened by handle) and in the detail (opened by the button).
 */
export function TrashTableDialog({
  table,
  ...rest
}: TrashTableDialogProps): React.JSX.Element {
  // ActionDialog is generic: the endpoint lives in the contract, and the config
  // `mutationFn` only invokes it.
  const trashTable = useTableTrashMutation()

  return (
    <ActionDialog
      {...rest}
      config={{
        mutationFn: () => trashTable.mutateAsync({ slug: table.slug }),
        invalidateKeys: [
          queryKeys.tables.detail(table.slug),
          queryKeys.tables.lists(),
        ],
        toast: {
          title: m.feedback_trash_table_dialog_table_moved_trash_2(),
          description: m.feedback_trash_table_dialog_table_moved_trash(),
        },
        navigation: {
          to: '/tables',
          search: { page: 1, perPage: 50 },
        },
        errorContext: m.feedback_trash_table_dialog_error_moving_table_trash(),
        testId: 'trash-table-dialog',
      }}
    >
      <ActionDialogHeader>
        <ActionDialogTitle>
          {m.kit_trash_table_dialog_move_table_trash({ name: table.name })}
        </ActionDialogTitle>
        <ActionDialogDescription>
          {m.kit_trash_table_dialog_when_confirm_action_table_moved()}
        </ActionDialogDescription>
      </ActionDialogHeader>
      <ActionDialogFooter>
        <ActionDialogCancel />
        <ActionDialogConfirm data-testid="trash-table-confirm-btn">
          {m.common_confirm()}
        </ActionDialogConfirm>
      </ActionDialogFooter>
    </ActionDialog>
  )
}

/** Restore the table from the trash: in the row menu and in the detail. */
export function RestoreTableDialog({
  table,
  ...rest
}: TrashTableDialogProps): React.JSX.Element {
  const restoreTable = useTableRestoreMutation()

  return (
    <ActionDialog
      {...rest}
      config={{
        mutationFn: () => restoreTable.mutateAsync({ slug: table.slug }),
        invalidateKeys: [
          queryKeys.tables.detail(table.slug),
          queryKeys.tables.lists(),
        ],
        toast: {
          title: m.feedback_trash_table_dialog_table_restored(),
          description: m.feedback_trash_table_dialog_table_restored_trash(),
        },
        errorContext:
          m.feedback_trash_table_dialog_error_restoring_table_trash(),
        destructive: false,
        testId: 'restore-table-dialog',
      }}
    >
      <ActionDialogHeader>
        <ActionDialogTitle>
          {m.kit_trash_table_dialog_restore_table_trash({ name: table.name })}
        </ActionDialogTitle>
        <ActionDialogDescription>
          {m.kit_trash_table_dialog_when_confirm_action_table_restored()}
        </ActionDialogDescription>
      </ActionDialogHeader>
      <ActionDialogFooter>
        <ActionDialogCancel />
        <ActionDialogConfirm data-testid="restore-table-confirm-btn">
          {m.common_confirm()}
        </ActionDialogConfirm>
      </ActionDialogFooter>
    </ActionDialog>
  )
}

type DeleteTableDialogProps = Merge<
  Omit<
    PermanentDeleteConfirmDialogProps,
    'itemsCount' | 'isPending' | 'onConfirm' | 'children'
  >,
  { readonly table: WorkspaceTableShowResponse }
>

/**
 * Delete the table permanently (with the captcha challenge) and go back to the
 * list: in the row menu and in the detail.
 */
export function DeleteTableDialog({
  table,
  ...rest
}: DeleteTableDialogProps): React.JSX.Element {
  const navigate = useNavigate()
  const hardDelete = useTableDeleteMutation({
    async onSuccess(_data, _variables, _onMutateResult, { client }) {
      toast.success(m.kit_trash_table_dialog_table_permanently_deleted_2(), {
        description: m.kit_trash_table_dialog_table_permanently_deleted(),
      })
      // Leaves before invalidating: with the detail still mounted, invalidation
      // refetched the GET of the table that had just disappeared (404).
      await navigate({
        to: '/tables',
        replace: true,
        search: { page: 1, perPage: 50 },
      })
      await invalidateResources(client, [['tables']])
    },
    onError(error) {
      handleApiError(error, {
        context: m.feedback_trash_table_dialog_error_deleting_table(),
      })
    },
  })

  return (
    <PermanentDeleteConfirmDialog
      {...rest}
      itemsCount={1}
      isPending={hardDelete.isPending}
      onConfirm={(close) => {
        hardDelete.mutate({ slug: table.slug }, { onSuccess: close })
      }}
      testId="delete-table-dialog"
    >
      <PermanentDeleteHeader>
        <PermanentDeleteTitle>
          {m.kit_trash_table_dialog_permanently_delete_table({
            name: table.name,
          })}
        </PermanentDeleteTitle>
        <PermanentDeleteDescription>
          {m.kit_trash_table_dialog_action_irreversible_table_permanently_deleted()}
        </PermanentDeleteDescription>
      </PermanentDeleteHeader>
      <PermanentDeleteWarning />
      <PermanentDeleteChallenge />
      <PermanentDeleteFooter>
        <PermanentDeleteCancel data-testid="delete-table-cancel-btn" />
        <PermanentDeleteConfirm data-testid="delete-table-confirm-btn">
          {m.common_delete_permanently()}
        </PermanentDeleteConfirm>
      </PermanentDeleteFooter>
    </PermanentDeleteConfirmDialog>
  )
}
