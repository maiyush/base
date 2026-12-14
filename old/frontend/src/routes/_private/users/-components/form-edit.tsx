import { useSuspenseQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import React from 'react'

import {
  FormShell,
  FormShellContent,
  FormShellDiscard,
  FormShellFooter,
  FormShellHeader,
  FormShellLeaveGuard,
  FormShellSubmit,
  FormShellTitle,
} from '#/components/common/form-shell'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { useResourceForm } from '#/hooks/use-resource-form'
import { useWorkspaceSlug } from '#/hooks/use-workspace-slug'
import { useUserUpdateMutation } from '#/integrations/tanstack-query/mutations/user'
import { userQueryOptions } from '#/integrations/tanstack-query/queries/user'
import { userMetadataGroupsQueryOptions } from '#/integrations/tanstack-query/queries/user-metadata-group'
import { detached } from '#/lib/detached'
import {
  metadataDefaults,
  metadataPayload,
  withMetadataValidation,
} from '#/lib/user-metadata'
import { m } from '#/paraglide/messages.js'

import {
  USERS_BACK,
  USER_UPDATE_FORM_FIELDS,
  UserFieldsUpdate,
  UserUpdateFormValidator,
} from './form-fields'

const route = getRouteApi('/_private/users/$userId/edit')

export function UserFormEdit(): React.JSX.Element {
  const { userId } = route.useParams()
  const { data: user } = useSuspenseQuery(userQueryOptions(userId))
  const { data: metadataGroups } = useSuspenseQuery(
    userMetadataGroupsQueryOptions(),
  )

  // Active workspace: the account groups become read only (`PATCH /users`
  // discards them there, and the change is made in Ambientes › Membros).
  const inWorkspace = Boolean(useWorkspaceSlug())

  // Saving or discarding goes back to the detail, without stacking the edit.
  const detail = { to: '/users/$userId', params: { userId } } as const

  const [allowPasswordChange, setAllowPasswordChange] = React.useState(false)

  const { form, formId, isPending, onSubmit, discard } = useResourceForm({
    formId: 'user-update-form',
    validator: UserUpdateFormValidator,
    composeResolver: (base) =>
      withMetadataValidation(
        base,
        metadataGroups,
        false,
        (values) => values.metadata,
      ),
    defaults: {
      name: user.name,
      email: user.email,
      password: '',
      status: user.status,
      group: user.group._id,
      groups: user.groups?.map((group) => group._id) ?? [],
      metadata: metadataDefaults(metadataGroups, user.metadata),
    },
    fields: USER_UPDATE_FORM_FIELDS,
    mutation: useUserUpdateMutation,
    invalidate: [queryKeys.users.all],
    success: {
      title: m.users_form_edit_success_title(),
      description: m.users_form_edit_success_description(),
    },
    error: m.users_form_edit_error(),
    // On save, goes back to read mode; reopening the edit builds the form
    // again from what was just saved (the list was already invalidated).
    backTo: detail,
    payload: (values) => {
      const { password, group, groups, metadata, ...rest } = values
      // Inside a workspace the account groups do not go in the patch: they are
      // installation refs, the backend discards them, and sending a workspace id
      // answers 409 `WORKSPACE_MEMBER_GROUPS_READONLY`. The screen shows them in
      // read mode and the change has an owner: Ambientes › Membros.
      return {
        ...rest,
        _id: user._id,
        metadata: metadataPayload(metadata, metadataGroups, false),
        ...(!inWorkspace && { group, groups }),
        // `password` is nullable in the schema (empty = "do not change"): it only goes
        // when the change is on and it came filled.
        ...(allowPasswordChange && password && { password }),
      }
    },
  })

  return (
    <FormShell
      data-testid="user-detail-page"
      formId={formId}
      back={USERS_BACK}
      isPending={isPending}
      onDiscard={discard}
    >
      <FormShellHeader borderBottom={false}>
        <FormShellTitle>{m.users_form_edit_edit_user()}</FormShellTitle>
      </FormShellHeader>

      <FormShellContent
        data-testid="user-update-form"
        onSubmit={detached(onSubmit)}
      >
        <UserFieldsUpdate
          form={form}
          isPending={isPending}
          mode="edit"
          allowPasswordChange={allowPasswordChange}
          onAllowPasswordChangeChange={setAllowPasswordChange}
          user={user}
          inWorkspace={inWorkspace}
          metadataGroups={metadataGroups}
        />
      </FormShellContent>

      <FormShellFooter>
        <FormShellDiscard data-testid="user-update-cancel-btn" />
        <FormShellSubmit data-testid="user-update-submit-btn" />
      </FormShellFooter>
      <FormShellLeaveGuard form={form} />
    </FormShell>
  )
}
