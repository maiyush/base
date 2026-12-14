import { useNavigate } from '@tanstack/react-router'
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
import { useUserMetadataGroupCreateMutation } from '#/integrations/tanstack-query/mutations/user-metadata-group'
import { detached } from '#/lib/detached'
import { m } from '#/paraglide/messages.js'
import { AdministratorUserMetadataGroupCreateValidator } from '@lowcodejs/shared'

import {
  METADATA_GROUP_FORM_FIELDS,
  MetadataGroupFields,
  USER_METADATA_GROUPS_BACK,
  metadataGroupFormDefaults,
} from './form-fields'

export function MetadataGroupFormCreate(): React.JSX.Element {
  const navigate = useNavigate()

  const { form, formId, isPending, onSubmit } = useResourceForm({
    formId: 'create-metadata-group-form',
    validator: AdministratorUserMetadataGroupCreateValidator,
    defaults: metadataGroupFormDefaults,
    fields: METADATA_GROUP_FORM_FIELDS,
    mutation: useUserMetadataGroupCreateMutation,
    invalidate: [queryKeys.userMetadataGroups.all],
    success: {
      title: m.user_metadata_group_form_create_success_title(),
      description: m.user_metadata_group_form_create_success_description(),
    },
    error: m.user_metadata_group_form_create_error(),
    payload: (values) => ({
      name: values.name,
      description: values.description || null,
      active: values.active,
    }),
    // After creating the group, the useful screen is its own: the fields go there.
    onSaved: (group) => {
      void navigate({
        to: '/user-metadata-groups/$groupId',
        params: { groupId: group._id },
      })
    },
  })

  return (
    <FormShell
      data-testid="create-metadata-group-page"
      formId={formId}
      back={USER_METADATA_GROUPS_BACK}
      isPending={isPending}
    >
      <FormShellHeader>
        <FormShellTitle>
          {m.user_metadata_group_form_create_title()}
        </FormShellTitle>
      </FormShellHeader>

      <FormShellContent
        data-testid="create-metadata-group-form"
        onSubmit={detached(onSubmit)}
      >
        <MetadataGroupFields
          form={form}
          isPending={isPending}
        />
      </FormShellContent>

      <FormShellFooter>
        <FormShellDiscard data-testid="create-metadata-group-cancel-btn" />
        <FormShellSubmit data-testid="create-metadata-group-submit-btn">
          {m.common_create()}
        </FormShellSubmit>
      </FormShellFooter>
      <FormShellLeaveGuard form={form} />
    </FormShell>
  )
}
