import { useSuspenseQuery } from '@tanstack/react-query'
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
import { useUserCreateMutation } from '#/integrations/tanstack-query/mutations/user'
import { userMetadataGroupsQueryOptions } from '#/integrations/tanstack-query/queries/user-metadata-group'
import { detached } from '#/lib/detached'
import { metadataPayload, withMetadataValidation } from '#/lib/user-metadata'
import { m } from '#/paraglide/messages.js'

import {
  USERS_BACK,
  USER_FORM_FIELDS,
  UserCreateFormValidator,
  UserFieldsCreate,
  userFormDefaultValues,
} from './form-fields'

export function UserFormCreate(): React.JSX.Element {
  const { data: metadataGroups } = useSuspenseQuery(
    userMetadataGroupsQueryOptions(),
  )
  const { form, formId, isPending, onSubmit } = useResourceForm({
    formId: 'create-user-form',
    validator: UserCreateFormValidator,
    composeResolver: (base) =>
      withMetadataValidation(
        base,
        metadataGroups,
        false,
        (values) => values.metadata,
      ),
    defaults: userFormDefaultValues(metadataGroups),
    fields: USER_FORM_FIELDS,
    mutation: useUserCreateMutation,
    invalidate: [queryKeys.users.all],
    backTo: USERS_BACK,
    success: {
      title: m.users_form_create_success_title(),
      description: m.users_form_create_success_description(),
    },
    error: m.users_form_create_error(),
    payload: (values) => ({
      ...values,
      metadata: metadataPayload(values.metadata, metadataGroups, false),
    }),
  })

  return (
    <FormShell
      data-testid="create-user-page"
      formId={formId}
      back={USERS_BACK}
      isPending={isPending}
    >
      <FormShellHeader>
        <FormShellTitle>{m.users_form_create_create_new_user()}</FormShellTitle>
      </FormShellHeader>

      <FormShellContent
        data-testid="create-user-form"
        onSubmit={detached(onSubmit)}
      >
        <UserFieldsCreate
          form={form}
          isPending={isPending}
          metadataGroups={metadataGroups}
        />
      </FormShellContent>

      <FormShellFooter>
        <FormShellDiscard />
        <FormShellSubmit>{m.common_create()}</FormShellSubmit>
      </FormShellFooter>
      <FormShellLeaveGuard form={form} />
    </FormShell>
  )
}
