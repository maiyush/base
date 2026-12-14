import { noop, useQueryClient } from '@tanstack/react-query'
import { getRouteApi, useRouter } from '@tanstack/react-router'
import React from 'react'

import { BulkTrashActions } from '#/components/common/bulk-archive'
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
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { useDataTable } from '#/hooks/use-data-table'
import { usePlaneAccess } from '#/hooks/use-plane-access'
import {
  useGroupBulkDeleteMutation,
  useGroupBulkRestoreMutation,
  useGroupBulkTrashMutation,
  useGroupDeleteMutation,
  useGroupRemoveFromTrashMutation,
  useGroupSendToTrashMutation,
} from '#/integrations/tanstack-query/mutations/user-group'
import { groupQueryOptions } from '#/integrations/tanstack-query/queries/user-group'
import { isSystemGroup } from '#/lib/labels'
import { bulkTrashFeedback, singleTrashFeedback } from '#/lib/mutation-feedback'
import { m } from '#/paraglide/messages.js'
import type { AdministratorUserGroupShowResponse } from '@lowcodejs/shared'

import { buildColumns } from './group-columns'

const route = getRouteApi('/_private/groups/')

type Props = {
  readonly data: Array<AdministratorUserGroupShowResponse>
}

export function TableGroups({ data }: Props): React.JSX.Element {
  const router = useRouter()
  const queryClient = useQueryClient()
  const search = route.useSearch()

  // Group hard-delete/trash is MASTER-only, resolved through the group closure.
  const { master } = usePlaneAccess()
  const canTrash = master
  const isTrashView = search.trashed === true

  const targets = useTrashTargets<AdministratorUserGroupShowResponse>()

  const navigateToGroup = (groupId: string): void => {
    void router.navigate({
      to: '/groups/$groupId',
      params: { groupId },
    })
  }

  const groupsKey = queryKeys.groups.all
  const feedback = bulkTrashFeedback('group', groupsKey)

  const single = singleTrashFeedback('group', groupsKey)
  const sendToTrash = useGroupSendToTrashMutation(single.trash())
  const removeFromTrash = useGroupRemoveFromTrashMutation(single.restore())
  const groupDelete = useGroupDeleteMutation(single.remove())

  const bulkTrash = useGroupBulkTrashMutation(feedback.trash)
  const bulkRestore = useGroupBulkRestoreMutation(feedback.restore)
  const bulkDelete = useGroupBulkDeleteMutation(feedback.remove)

  const isAnySinglePending =
    sendToTrash.isPending || removeFromTrash.isPending || groupDelete.isPending

  const columns = buildColumns({
    canTrash,
    isMaster: master,
    isPending: isAnySinglePending,
    onSendToTrash: targets.trash.request,
    onRemoveFromTrash: targets.restore.request,
    onPermanentDelete: targets.remove.request,
  })

  const table = useDataTable({
    data,
    columns,
    getRowId: (row) => row._id,
    enableRowSelection: (row) => canTrash && !isSystemGroup(row.original),
    persistKey: 'admin:groups',
    initialColumnPinning: trashColumnPinning(canTrash),
  })

  return (
    <>
      <ListShellColumnToggle table={table} />
      <DataTable
        data-testid="groups-table"
        table={table}
        onRowClick={(group) => {
          navigateToGroup(group._id)
        }}
        onRowIntent={(group) => {
          void queryClient
            .query({
              ...groupQueryOptions(group._id),
              staleTime: 'static',
            })
            .catch(noop)
        }}
      />

      <BulkTrashActions
        table={table}
        isTrashView={isTrashView}
        canDelete={master}
        noun="grupos"
        testIdNoun="groups"
        trash={bulkTrash}
        restore={bulkRestore}
        remove={bulkDelete}
      />

      <TrashConfirmsTrash
        target={targets.trash}
        isPending={sendToTrash.isPending}
        onConfirm={(group, close) => {
          sendToTrash.mutate({ _id: group._id }, { onSuccess: close })
        }}
        testId="trash-group-dialog"
      >
        {(group) => (
          <ConfirmDialogHeader>
            <ConfirmDialogTitle>
              {m.groups_table_groups_move_group_trash({ name: group.name })}
            </ConfirmDialogTitle>
            <ConfirmDialogDescription>
              {m.groups_table_groups_when_confirm_action_group_moved()}
            </ConfirmDialogDescription>
          </ConfirmDialogHeader>
        )}
      </TrashConfirmsTrash>

      <TrashConfirmsRestore
        target={targets.restore}
        isPending={removeFromTrash.isPending}
        onConfirm={(group, close) => {
          removeFromTrash.mutate({ _id: group._id }, { onSuccess: close })
        }}
        testId="restore-group-dialog"
      >
        {(group) => (
          <ConfirmDialogHeader>
            <ConfirmDialogTitle>
              {m.groups_table_groups_restore_group_trash({ name: group.name })}
            </ConfirmDialogTitle>
            <ConfirmDialogDescription>
              {m.groups_table_groups_when_confirm_action_group_restored()}
            </ConfirmDialogDescription>
          </ConfirmDialogHeader>
        )}
      </TrashConfirmsRestore>

      <TrashConfirmsDelete
        target={targets.remove}
        isPending={groupDelete.isPending}
        onConfirm={(group, close) => {
          groupDelete.mutate({ _id: group._id }, { onSuccess: close })
        }}
        testId="delete-group-dialog"
      >
        {(group) => (
          <PermanentDeleteHeader>
            <PermanentDeleteTitle>
              {m.groups_table_groups_delete_group_permanently({
                name: group.name,
              })}
            </PermanentDeleteTitle>
            <PermanentDeleteDescription>
              {m.groups_table_groups_action_irreversible_group_permanently_deleted()}
            </PermanentDeleteDescription>
          </PermanentDeleteHeader>
        )}
      </TrashConfirmsDelete>
    </>
  )
}
