import { ArchiveBoxIcon, PencilIcon, TrashIcon } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import type React from 'react'

import {
  ActionDialog,
  ActionDialogCancel,
  ActionDialogConfirm,
  ActionDialogDescription,
  ActionDialogFooter,
  ActionDialogHeader,
  ActionDialogTitle,
} from '#/components/common/action-dialog'
import {
  PermanentDeleteCancel,
  PermanentDeleteChallenge,
  PermanentDeleteConfirm,
  PermanentDeleteDescription,
  PermanentDeleteFooter,
  PermanentDeleteHeader,
  PermanentDeleteTitle,
  PermanentDeleteWarning,
} from '#/components/common/permanent-delete-confirm-dialog'
import { Button } from '#/components/ui/button'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import {
  useGroupDeleteMutation,
  useGroupRemoveFromTrashMutation,
} from '#/integrations/tanstack-query/mutations/user-group'
import { isSystemGroup } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'
import type { AdministratorUserGroupShowResponse } from '@lowcodejs/shared'

import { GROUPS_BACK } from './form-fields'

export type GroupDetailActionsProps = {
  readonly group: AdministratorUserGroupShowResponse
  /** Only MASTER deletes permanently; resolved through the group closure. */
  readonly master: boolean
}

/**
 * The header actions in read mode. Edit when the group is active;
 * restore and delete when it is in the trash.
 */
export function GroupDetailActions({
  group,
  master,
}: GroupDetailActionsProps): React.JSX.Element {
  // The ActionDialog is generic: the endpoint lives in the contract, and the config
  // `mutationFn` only invokes it.
  const restoreGroup = useGroupRemoveFromTrashMutation()
  const deleteGroup = useGroupDeleteMutation()

  return (
    <>
      {!group.trashed && !isSystemGroup(group) && (
        <Button
          data-testid="group-edit-btn"
          className="px-2 cursor-pointer max-w-40 w-full"
          size="sm"
          nativeButton={false}
          render={
            <Link
              role={undefined}
              to="/groups/$groupId/edit"
              params={{ groupId: group._id }}
            />
          }
        >
          <PencilIcon data-icon="inline-start" />
          <span>{m.common_edit()}</span>
        </Button>
      )}

      {group.trashed && (
        <ActionDialog
          render={
            <Button
              data-testid="group-restore-btn"
              type="button"
              className="px-2 cursor-pointer"
              size="sm"
              variant="outline"
            >
              <ArchiveBoxIcon data-icon="inline-start" />
              <span>{m.common_restore()}</span>
            </Button>
          }
          config={{
            mutationFn: async () => {
              await restoreGroup.mutateAsync({ _id: group._id })
            },
            invalidateKeys: [queryKeys.groups.all],
            toast: {
              title: m.feedback_group_detail_actions_group_restored(),
              description:
                m.feedback_group_detail_actions_group_restored_trash(),
            },
            errorContext:
              m.feedback_group_detail_actions_error_restoring_group(),
            destructive: false,
            testId: 'restore-group-dialog',
          }}
        >
          <ActionDialogHeader>
            <ActionDialogTitle>
              {m.groups_group_detail_actions_restore_group_trash({
                name: group.name,
              })}
            </ActionDialogTitle>
            <ActionDialogDescription>
              {m.groups_group_detail_actions_when_confirm_action_group_restored()}
            </ActionDialogDescription>
          </ActionDialogHeader>
          <ActionDialogFooter>
            <ActionDialogCancel />
            <ActionDialogConfirm data-testid="restore-group-confirm-btn">
              {m.common_confirm()}
            </ActionDialogConfirm>
          </ActionDialogFooter>
        </ActionDialog>
      )}

      {group.trashed && master && (
        <ActionDialog
          render={
            <Button
              data-testid="group-delete-btn"
              type="button"
              className="px-2 cursor-pointer"
              size="sm"
              variant="destructive"
            >
              <TrashIcon data-icon="inline-start" />
              <span>{m.common_delete_permanently()}</span>
            </Button>
          }
          config={{
            mutationFn: async () => {
              await deleteGroup.mutateAsync({ _id: group._id })
            },
            invalidateKeys: [queryKeys.groups.all],
            toast: {
              title:
                m.feedback_group_detail_actions_group_permanently_deleted_2(),
              description:
                m.feedback_group_detail_actions_group_permanently_deleted(),
            },
            navigation: GROUPS_BACK,
            errorContext:
              m.feedback_group_detail_actions_error_permanently_deleting_group(),
            testId: 'delete-group-dialog',
            permanent: true,
          }}
        >
          <PermanentDeleteHeader>
            <PermanentDeleteTitle>
              {m.groups_group_detail_actions_delete_group_permanently({
                name: group.name,
              })}
            </PermanentDeleteTitle>
            <PermanentDeleteDescription>
              {m.groups_group_detail_actions_action_irreversible_group()}
            </PermanentDeleteDescription>
          </PermanentDeleteHeader>
          <PermanentDeleteWarning />
          <PermanentDeleteChallenge />
          <PermanentDeleteFooter>
            <PermanentDeleteCancel />
            <PermanentDeleteConfirm data-testid="delete-group-confirm-btn">
              {m.common_delete_permanently()}
            </PermanentDeleteConfirm>
          </PermanentDeleteFooter>
        </ActionDialog>
      )}
    </>
  )
}
