import { PencilIcon, TrashIcon } from '@phosphor-icons/react'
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
import { Button } from '#/components/ui/button'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import {
  useUserMetadataFieldDeleteMutation,
  useUserMetadataGroupDeleteMutation,
} from '#/integrations/tanstack-query/mutations/user-metadata-group'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorUserMetadataFieldShowResponse,
  AdministratorUserMetadataGroupShowResponse,
} from '@lowcodejs/shared'

import { USER_METADATA_GROUPS_BACK } from './form-fields'

/** Edit and delete the group: the header of the detail. */
export function MetadataGroupActions({
  group,
}: {
  readonly group: AdministratorUserMetadataGroupShowResponse
}): React.JSX.Element {
  const deleteGroup = useUserMetadataGroupDeleteMutation()

  return (
    <>
      <Button
        data-testid="metadata-group-edit-btn"
        className="px-2 cursor-pointer max-w-40 w-full"
        size="sm"
        nativeButton={false}
        render={
          <Link
            role={undefined}
            to="/user-metadata-groups/$groupId/edit"
            params={{ groupId: group._id }}
          />
        }
      >
        <PencilIcon data-icon="inline-start" />
        <span>{m.common_edit()}</span>
      </Button>

      <ActionDialog
        render={
          <Button
            data-testid="metadata-group-delete-btn"
            type="button"
            className="px-2 cursor-pointer"
            size="sm"
            variant="destructive"
          >
            <TrashIcon data-icon="inline-start" />
            <span>{m.common_delete()}</span>
          </Button>
        }
        config={{
          mutationFn: async () => {
            await deleteGroup.mutateAsync({ _id: group._id })
          },
          invalidateKeys: [queryKeys.userMetadataGroups.all],
          toast: {
            title: m.user_metadata_group_delete_success_title(),
            description: m.user_metadata_group_delete_success_description(),
          },
          navigation: { ...USER_METADATA_GROUPS_BACK, search: {} },
          errorContext: m.user_metadata_group_delete_error(),
          testId: 'delete-metadata-group-dialog',
        }}
      >
        <ActionDialogHeader>
          <ActionDialogTitle>
            {m.user_metadata_group_delete_title({ name: group.name })}
          </ActionDialogTitle>
          <ActionDialogDescription>
            {m.user_metadata_group_delete_description()}
          </ActionDialogDescription>
        </ActionDialogHeader>
        <ActionDialogFooter>
          <ActionDialogCancel />
          <ActionDialogConfirm data-testid="delete-metadata-group-confirm-btn">
            {m.common_delete()}
          </ActionDialogConfirm>
        </ActionDialogFooter>
      </ActionDialog>
    </>
  )
}

/** The delete button of a field, with the confirmation. */
export function MetadataFieldDeleteButton({
  group,
  field,
}: {
  readonly group: AdministratorUserMetadataGroupShowResponse
  readonly field: AdministratorUserMetadataFieldShowResponse
}): React.JSX.Element {
  const deleteField = useUserMetadataFieldDeleteMutation()

  return (
    <ActionDialog
      render={
        <Button
          data-testid={`metadata-field-delete-btn-${field.slug}`}
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={m.user_metadata_field_delete_label({ name: field.name })}
        >
          <TrashIcon />
        </Button>
      }
      config={{
        mutationFn: async () => {
          await deleteField.mutateAsync({ _id: group._id, slug: field.slug })
        },
        invalidateKeys: [queryKeys.userMetadataGroups.all],
        toast: {
          title: m.user_metadata_field_delete_success_title(),
          description: m.user_metadata_field_delete_success_description(),
        },
        errorContext: m.user_metadata_field_delete_error(),
        testId: 'delete-metadata-field-dialog',
      }}
    >
      <ActionDialogHeader>
        <ActionDialogTitle>
          {m.user_metadata_field_delete_title({ name: field.name })}
        </ActionDialogTitle>
        <ActionDialogDescription>
          {m.user_metadata_field_delete_description()}
        </ActionDialogDescription>
      </ActionDialogHeader>
      <ActionDialogFooter>
        <ActionDialogCancel />
        <ActionDialogConfirm data-testid="delete-metadata-field-confirm-btn">
          {m.common_delete()}
        </ActionDialogConfirm>
      </ActionDialogFooter>
    </ActionDialog>
  )
}
