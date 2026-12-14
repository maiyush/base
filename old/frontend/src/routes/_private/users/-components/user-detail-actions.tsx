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
  useUserDeleteMutation,
  useUserRemoveFromTrashMutation,
} from '#/integrations/tanstack-query/mutations/user'
import { m } from '#/paraglide/messages.js'
import type { AdministratorUserShowResponse } from '@lowcodejs/shared'

import { USERS_BACK } from './form-fields'

export type UserDetailActionsProps = {
  readonly user: AdministratorUserShowResponse
  /** Only MASTER deletes permanently; resolved through the group closure. */
  readonly master: boolean
}

/**
 * The header actions in read mode. Edit when the user is active;
 * restore and delete when in the trash.
 */
export function UserDetailActions({
  user,
  master,
}: UserDetailActionsProps): React.JSX.Element {
  const restoreUser = useUserRemoveFromTrashMutation()
  const deleteUser = useUserDeleteMutation()

  return (
    <>
      {!user.trashed && (
        <Button
          data-testid="user-edit-btn"
          className="px-2 cursor-pointer max-w-40 w-full"
          size="sm"
          nativeButton={false}
          render={
            <Link
              role={undefined}
              to="/users/$userId/edit"
              params={{ userId: user._id }}
            />
          }
        >
          <PencilIcon data-icon="inline-start" />
          <span>{m.common_edit()}</span>
        </Button>
      )}

      {user.trashed && (
        <ActionDialog
          render={
            <Button
              data-testid="user-restore-btn"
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
            mutationFn: async function () {
              await restoreUser.mutateAsync({ _id: user._id })
            },
            invalidateKeys: [queryKeys.users.all],
            toast: {
              title: m.feedback_user_detail_actions_user_restored(),
              description: m.feedback_user_detail_actions_user_restored_trash(),
            },
            errorContext: m.feedback_user_detail_actions_error_restoring_user(),
            destructive: false,
            testId: 'restore-user-dialog',
          }}
        >
          <ActionDialogHeader>
            <ActionDialogTitle>
              {m.users_user_detail_actions_restore_user_trash({
                name: user.name,
              })}
            </ActionDialogTitle>
            <ActionDialogDescription>
              {m.users_user_detail_actions_when_confirm_action_user_restored()}
            </ActionDialogDescription>
          </ActionDialogHeader>
          <ActionDialogFooter>
            <ActionDialogCancel />
            <ActionDialogConfirm data-testid="restore-user-confirm-btn">
              {m.common_confirm()}
            </ActionDialogConfirm>
          </ActionDialogFooter>
        </ActionDialog>
      )}

      {user.trashed && master && (
        <ActionDialog
          render={
            <Button
              data-testid="user-delete-btn"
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
            mutationFn: async function () {
              await deleteUser.mutateAsync({ _id: user._id })
            },
            invalidateKeys: [queryKeys.users.all],
            toast: {
              title:
                m.feedback_user_detail_actions_user_permanently_deleted_2(),
              description:
                m.feedback_user_detail_actions_user_permanently_deleted(),
            },
            navigation: USERS_BACK,
            errorContext:
              m.feedback_user_detail_actions_error_permanently_deleting_user(),
            testId: 'delete-user-dialog',
            permanent: true,
          }}
        >
          <PermanentDeleteHeader>
            <PermanentDeleteTitle>
              {m.users_user_detail_actions_delete_user_permanently({
                name: user.name,
              })}
            </PermanentDeleteTitle>
            <PermanentDeleteDescription>
              {m.users_user_detail_actions_action_irreversible_user_permanently_deleted()}
            </PermanentDeleteDescription>
          </PermanentDeleteHeader>
          <PermanentDeleteWarning />
          <PermanentDeleteChallenge />
          <PermanentDeleteFooter>
            <PermanentDeleteCancel />
            <PermanentDeleteConfirm data-testid="delete-user-confirm-btn">
              {m.common_delete_permanently()}
            </PermanentDeleteConfirm>
          </PermanentDeleteFooter>
        </ActionDialog>
      )}
    </>
  )
}
