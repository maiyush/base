import { PowerIcon } from '@phosphor-icons/react'
import { noop, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { getRouteApi, useRouter } from '@tanstack/react-router'
import React from 'react'

import {
  BulkActionBarExtra,
  BulkTrashActions,
} from '#/components/common/bulk-archive'
import {
  ConfirmDialogDescription,
  ConfirmDialogHeader,
  ConfirmDialogTitle,
} from '#/components/common/confirm-dialog'
import { ListShellColumnToggle } from '#/components/common/list-shell'
import {
  PermanentDeleteDescription,
  PermanentDeleteHeader,
  PermanentDeleteTitle,
} from '#/components/common/permanent-delete-confirm-dialog'
import { DataTable } from '#/components/common/table'
import {
  TrashConfirmsDelete,
  TrashConfirmsRestore,
  TrashConfirmsTrash,
  trashColumnPinning,
  useTrashTargets,
} from '#/components/common/trash-confirms'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { Spinner } from '#/components/ui/spinner'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { useDataTable } from '#/hooks/use-data-table'
import { usePlaneAccess } from '#/hooks/use-plane-access'
import {
  useUserBulkDeleteMutation,
  useUserBulkRestoreMutation,
  useUserBulkTrashMutation,
  useUserBulkUpdateMutation,
  useUserDeleteMutation,
  useUserRemoveFromTrashMutation,
  useUserSendToTrashMutation,
} from '#/integrations/tanstack-query/mutations/user'
import { userQueryOptions } from '#/integrations/tanstack-query/queries/user'
import { userMetadataGroupsQueryOptions } from '#/integrations/tanstack-query/queries/user-metadata-group'
import { USER_STATUS } from '#/lib/entity'
import {
  bulkTrashFeedback,
  singleTrashFeedback,
  writeFeedback,
} from '#/lib/mutation-feedback'
import { metadataListColumns } from '#/lib/user-metadata'
import { m } from '#/paraglide/messages.js'
import type { AdministratorUserShowResponse, ValueOf } from '@lowcodejs/shared'

import { buildColumns } from './user-columns'

const route = getRouteApi('/_private/users/')

type Props = {
  readonly data: Array<AdministratorUserShowResponse>
}

export function TableUsers({ data }: Props): React.JSX.Element {
  const router = useRouter()
  const queryClient = useQueryClient()
  const search = route.useSearch()
  const { data: metadataGroups } = useSuspenseQuery(
    userMetadataGroupsQueryOptions(),
  )

  // Hard-delete is MASTER-only; trash/restore is open to privileged users. Both
  // resolved through the group closure (not only the main group).
  const { master, privileged: canTrash } = usePlaneAccess()
  const isTrashView = search.trashed === true

  // Single confirms (trash/restore) and hard delete: a dynamic target through handle+nonce.
  const targets = useTrashTargets<AdministratorUserShowResponse>()

  const navigateToUser = (userId: string): void => {
    void router.navigate({
      to: '/users/$userId',
      params: { userId },
    })
  }

  const usersKey = queryKeys.users.all
  const feedback = bulkTrashFeedback('user', usersKey)

  const single = singleTrashFeedback('user', usersKey)
  const sendToTrash = useUserSendToTrashMutation(single.trash())
  const removeFromTrash = useUserRemoveFromTrashMutation(single.restore())
  const userDelete = useUserDeleteMutation(single.remove())

  const bulkTrash = useUserBulkTrashMutation(feedback.trash)
  const bulkRestore = useUserBulkRestoreMutation(feedback.restore)
  const bulkDelete = useUserBulkDeleteMutation(feedback.remove)

  const bulkUpdateStatus = useUserBulkUpdateMutation(
    writeFeedback(
      usersKey,
      (result) => [
        m.users_table_users_users_updated({ count: result.modified }),
        m.feedback_table_users_users_status_changed(),
      ],
      m.feedback_table_users_error_changing_users_status(),
    ),
  )

  const isAnySinglePending =
    sendToTrash.isPending || removeFromTrash.isPending || userDelete.isPending

  const columns = buildColumns({
    canTrash,
    isMaster: master,
    metadataColumns: metadataListColumns(metadataGroups),
    isPending: isAnySinglePending,
    onSendToTrash: targets.trash.request,
    onRemoveFromTrash: targets.restore.request,
    onPermanentDelete: targets.remove.request,
  })

  const table = useDataTable({
    data,
    columns,
    getRowId: (row) => row._id,
    enableRowSelection: canTrash,
    persistKey: 'admin:users',
    initialColumnPinning: trashColumnPinning(canTrash),
  })

  const selectedIds = table.getSelectedRowModel().rows.map((r) => r.id)

  function updateStatus(status: ValueOf<typeof USER_STATUS>): void {
    bulkUpdateStatus.mutate(
      { ids: selectedIds, status },
      { onSuccess: () => table.resetRowSelection() },
    )
  }

  return (
    <>
      <ListShellColumnToggle table={table} />
      <DataTable
        data-testid="users-table"
        table={table}
        onRowClick={(user) => {
          navigateToUser(user._id)
        }}
        onRowIntent={(user) => {
          void queryClient
            .query({
              ...userQueryOptions(user._id),
              staleTime: 'static',
            })
            .catch(noop)
        }}
      />

      <BulkTrashActions
        table={table}
        isTrashView={isTrashView}
        canDelete={master}
        noun={m.users_table_users_users()}
        testIdNoun="users"
        trash={bulkTrash}
        restore={bulkRestore}
        remove={bulkDelete}
      >
        <BulkActionBarExtra>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  data-testid="bulk-user-status-btn"
                  disabled={bulkUpdateStatus.isPending}
                />
              }
            >
              {bulkUpdateStatus.isPending && (
                <Spinner data-icon="inline-start" />
              )}
              {!bulkUpdateStatus.isPending && (
                <PowerIcon data-icon="inline-start" />
              )}
              <span>{m.users_table_users_change_status()}</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuGroup>
                <DropdownMenuLabel>
                  {m.users_table_users_set_status()}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="cursor-pointer"
                  onClick={() => updateStatus(USER_STATUS.ACTIVE)}
                >
                  <span>{m.users_table_users_activate()}</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="cursor-pointer"
                  onClick={() => updateStatus(USER_STATUS.INACTIVE)}
                >
                  <span>{m.users_table_users_deactivate()}</span>
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </BulkActionBarExtra>
      </BulkTrashActions>

      <TrashConfirmsTrash
        target={targets.trash}
        isPending={sendToTrash.isPending}
        onConfirm={(user, close) => {
          sendToTrash.mutate({ _id: user._id }, { onSuccess: close })
        }}
        testId="trash-user-dialog"
      >
        {(user) => (
          <ConfirmDialogHeader>
            <ConfirmDialogTitle>
              {m.users_table_users_move_user_trash({ name: user.name })}
            </ConfirmDialogTitle>
            <ConfirmDialogDescription>
              {m.users_table_users_when_confirm_action_user_moved()}
            </ConfirmDialogDescription>
          </ConfirmDialogHeader>
        )}
      </TrashConfirmsTrash>

      <TrashConfirmsRestore
        target={targets.restore}
        isPending={removeFromTrash.isPending}
        onConfirm={(user, close) => {
          removeFromTrash.mutate({ _id: user._id }, { onSuccess: close })
        }}
        testId="restore-user-dialog"
      >
        {(user) => (
          <ConfirmDialogHeader>
            <ConfirmDialogTitle>
              {m.users_table_users_restore_user_trash({ name: user.name })}
            </ConfirmDialogTitle>
            <ConfirmDialogDescription>
              {m.users_table_users_when_confirm_action_user_restored()}
            </ConfirmDialogDescription>
          </ConfirmDialogHeader>
        )}
      </TrashConfirmsRestore>

      <TrashConfirmsDelete
        target={targets.remove}
        isPending={userDelete.isPending}
        onConfirm={(user, close) => {
          userDelete.mutate({ _id: user._id }, { onSuccess: close })
        }}
        testId="delete-user-dialog"
      >
        {(user) => (
          <PermanentDeleteHeader>
            <PermanentDeleteTitle>
              {m.users_table_users_delete_user_permanently({ name: user.name })}
            </PermanentDeleteTitle>
            <PermanentDeleteDescription>
              {m.users_table_users_action_irreversible_user_permanently_deleted()}
            </PermanentDeleteDescription>
          </PermanentDeleteHeader>
        )}
      </TrashConfirmsDelete>
    </>
  )
}
