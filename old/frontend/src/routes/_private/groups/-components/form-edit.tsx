import { useSuspenseQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import type React from 'react'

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
import { useGroupUpdateMutation } from '#/integrations/tanstack-query/mutations/user-group'
import { groupQueryOptions } from '#/integrations/tanstack-query/queries/user-group'
import { detached } from '#/lib/detached'
import { m } from '#/paraglide/messages.js'
import { AdministratorUserGroupCreateValidator } from '@lowcodejs/shared'

import {
  GROUPS_BACK,
  GROUP_FORM_FIELDS,
  GroupFieldsUpdate,
} from './form-fields'

const route = getRouteApi('/_private/groups/$groupId/edit')

export function GroupFormEdit(): React.JSX.Element {
  const { groupId } = route.useParams()
  const { data: group } = useSuspenseQuery(groupQueryOptions(groupId))

  // Saving or discarding goes back to the detail, without stacking the edit.
  const detail = { to: '/groups/$groupId', params: { groupId } } as const

  const { form, formId, isPending, onSubmit, discard } = useResourceForm({
    formId: 'group-update-form',
    // Editing asks for the same fields as creating, with the same rules: the PATCH
    // body is `AdministratorUserGroupUpdateValidator`, which only loosens them.
    validator: AdministratorUserGroupCreateValidator,
    defaults: {
      name: group.name,
      description: group.description ?? '',
      permissions: group.permissions.map((permission) => permission._id),
      encompasses: group.encompasses ?? [],
    },
    fields: GROUP_FORM_FIELDS,
    mutation: useGroupUpdateMutation,
    invalidate: [queryKeys.groups.all],
    success: {
      title: m.groups_form_edit_success_title(),
      description: m.groups_form_edit_success_description(),
    },
    error: m.groups_form_edit_error(),
    backTo: detail,
    payload: (values) => ({
      ...values,
      _id: group._id,
      description: values.description || null,
    }),
  })

  return (
    <FormShell
      data-testid="group-detail-page"
      formId={formId}
      back={GROUPS_BACK}
      isPending={isPending}
      onDiscard={discard}
    >
      <FormShellHeader borderBottom={false}>
        <FormShellTitle>{m.groups_form_edit_edit_group()}</FormShellTitle>
      </FormShellHeader>

      <FormShellContent
        data-testid="group-update-form"
        onSubmit={detached(onSubmit)}
      >
        <GroupFieldsUpdate
          form={form}
          isPending={isPending}
          mode="edit"
          slug={group.slug}
          groupId={group._id}
        />
      </FormShellContent>

      <FormShellFooter>
        <FormShellDiscard data-testid="group-update-cancel-btn" />
        <FormShellSubmit data-testid="group-update-submit-btn" />
      </FormShellFooter>
      <FormShellLeaveGuard form={form} />
    </FormShell>
  )
}
