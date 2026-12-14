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
import { useUserMetadataGroupUpdateMutation } from '#/integrations/tanstack-query/mutations/user-metadata-group'
import { userMetadataGroupQueryOptions } from '#/integrations/tanstack-query/queries/user-metadata-group'
import { detached } from '#/lib/detached'
import { m } from '#/paraglide/messages.js'
import { AdministratorUserMetadataGroupCreateValidator } from '@lowcodejs/shared'

import {
  METADATA_GROUP_FORM_FIELDS,
  MetadataGroupFields,
  USER_METADATA_GROUPS_BACK,
  metadataGroupToFormValues,
} from './form-fields'

const route = getRouteApi('/_private/user-metadata-groups/$groupId/edit')

export function MetadataGroupFormEdit(): React.JSX.Element {
  const { groupId } = route.useParams()
  const { data: group } = useSuspenseQuery(
    userMetadataGroupQueryOptions(groupId),
  )

  // Saving or discarding goes back to the detail, without stacking the edit.
  const detail = {
    to: '/user-metadata-groups/$groupId',
    params: { groupId },
  } as const

  const { form, formId, isPending, onSubmit, discard } = useResourceForm({
    formId: 'update-metadata-group-form',
    // Editing validates with the create validator: the update one, all optional,
    // would accept the erased name (`_standards/frontend.md` §4).
    validator: AdministratorUserMetadataGroupCreateValidator,
    defaults: metadataGroupToFormValues(group),
    fields: METADATA_GROUP_FORM_FIELDS,
    mutation: useUserMetadataGroupUpdateMutation,
    invalidate: [queryKeys.userMetadataGroups.all],
    backTo: detail,
    success: {
      title: m.user_metadata_group_form_edit_success_title(),
      description: m.user_metadata_group_form_edit_success_description(),
    },
    error: m.user_metadata_group_form_edit_error(),
    payload: (values) => ({
      _id: group._id,
      name: values.name,
      description: values.description || null,
      active: values.active,
    }),
  })

  return (
    <FormShell
      data-testid="update-metadata-group-page"
      formId={formId}
      back={USER_METADATA_GROUPS_BACK}
      isPending={isPending}
      onDiscard={discard}
    >
      <FormShellHeader borderBottom={false}>
        <FormShellTitle>
          {m.user_metadata_group_form_edit_title()}
        </FormShellTitle>
      </FormShellHeader>

      <FormShellContent
        data-testid="update-metadata-group-form"
        onSubmit={detached(onSubmit)}
      >
        <MetadataGroupFields
          form={form}
          isPending={isPending}
        />
      </FormShellContent>

      <FormShellFooter>
        <FormShellDiscard data-testid="update-metadata-group-cancel-btn" />
        <FormShellSubmit data-testid="update-metadata-group-submit-btn" />
      </FormShellFooter>
      <FormShellLeaveGuard form={form} />
    </FormShell>
  )
}
