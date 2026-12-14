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
import { useGroupCreateMutation } from '#/integrations/tanstack-query/mutations/user-group'
import { detached } from '#/lib/detached'
import { m } from '#/paraglide/messages.js'
import { AdministratorUserGroupCreateValidator } from '@lowcodejs/shared'

import {
  GROUPS_BACK,
  GROUP_FORM_FIELDS,
  GroupFieldsCreate,
  groupFormDefaultValues,
} from './form-fields'

export function GroupFormCreate(): React.JSX.Element {
  const { form, formId, isPending, onSubmit } = useResourceForm({
    formId: 'create-group-form',
    validator: AdministratorUserGroupCreateValidator,
    defaults: groupFormDefaultValues,
    fields: GROUP_FORM_FIELDS,
    mutation: useGroupCreateMutation,
    invalidate: [queryKeys.groups.all],
    backTo: GROUPS_BACK,
    success: {
      title: m.groups_form_create_success_title(),
      description: m.groups_form_create_success_description(),
    },
    error: m.groups_form_create_error(),
    payload: (values) => ({
      name: values.name,
      description: values.description || null,
      permissions: values.permissions,
      encompasses: values.encompasses,
    }),
  })

  return (
    <FormShell
      data-testid="create-group-page"
      formId={formId}
      back={GROUPS_BACK}
      isPending={isPending}
    >
      <FormShellHeader>
        <FormShellTitle>
          {m.groups_form_create_create_new_group()}
        </FormShellTitle>
      </FormShellHeader>

      <FormShellContent
        data-testid="create-group-form"
        onSubmit={detached(onSubmit)}
      >
        <GroupFieldsCreate
          form={form}
          isPending={isPending}
        />
      </FormShellContent>

      <FormShellFooter>
        <FormShellDiscard data-testid="create-group-cancel-btn" />
        <FormShellSubmit data-testid="create-group-submit-btn">
          {m.common_create()}
        </FormShellSubmit>
      </FormShellFooter>
      <FormShellLeaveGuard form={form} />
    </FormShell>
  )
}
