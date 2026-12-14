import { PencilIcon } from '@phosphor-icons/react'
import { useSuspenseQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import React from 'react'
import { toast } from 'sonner'

import {
  FormShell,
  FormShellDiscard,
  FormShellFooter,
  FormShellForm,
  FormShellSubmit,
} from '#/components/common/form-shell'
import type { FormMode } from '#/components/common/form-shell/form-shell-context'
import {
  PageHeader,
  PageHeaderTitle,
  PageShellHeader,
} from '#/components/common/page-shell'
import { Button } from '#/components/ui/button'
import { useMutationForm } from '#/hooks/use-mutation-form'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useProfileUpdateMutation } from '#/integrations/tanstack-query/mutations/user'
import { profileQueryOptions } from '#/integrations/tanstack-query/queries/user'
import { userMetadataGroupsQueryOptions } from '#/integrations/tanstack-query/queries/user-metadata-group'
import { detached } from '#/lib/detached'
import { metadataPayload, withMetadataValidation } from '#/lib/user-metadata'
import { m } from '#/paraglide/messages.js'
import type {
  AccountProfileUpdatePayload,
  AdministratorUserShowResponse,
} from '@lowcodejs/shared'

import type { ProfileUpdateFormValues } from './profile-fields'
import {
  AccountProfileFormValidator,
  PROFILE_UPDATE_FORM_FIELDS,
  ProfileFields,
  profileToFormValues,
} from './profile-fields'
import { ProfileView } from './profile-view'
import { useConfirmEmail } from '../-use-confirm-email'

const FORM_ID = 'profile-update-form'
const BACK = { to: '/' } as const

export function ProfileDetail(): React.JSX.Element {
  const navigate = useNavigate()
  const { data } = useSuspenseQuery(profileQueryOptions())
  // The link of the new mailbox lands here with `?confirm-email=<code>`.
  useConfirmEmail()

  // Leaving the profile does not touch the sidebar, so the FormShell default does not fit.
  const goBack = (): void => {
    void navigate({ to: '/', replace: true })
  }

  const [mode, setMode] = React.useState<'show' | 'edit'>('show')

  return (
    <FormShell
      data-testid="profile-page"
      formId={FORM_ID}
      back={BACK}
      onBack={goBack}
    >
      {/* The header is hand-made, not FormShellHeader: this screen has no
          back arrow. */}
      <PageShellHeader borderBottom={false}>
        <PageHeader>
          <PageHeaderTitle>{m.profile_detail_user_profile()}</PageHeaderTitle>
        </PageHeader>

        {mode === 'show' && (
          <Button
            type="button"
            className="px-2 cursor-pointer max-w-40 w-full"
            size="sm"
            onClick={() => setMode('edit')}
            data-testid="profile-edit-btn"
          >
            <PencilIcon data-icon="inline-start" />
            <span>{m.common_edit()}</span>
          </Button>
        )}
      </PageShellHeader>

      <ProfileUpdateContent
        data={data}
        mode={mode}
        setMode={setMode}
      />
    </FormShell>
  )
}

/** The props of a content that toggles between view and edit over the same entity. */
type ProfileUpdateContentProps = {
  data: AdministratorUserShowResponse
  mode: FormMode
  setMode: React.Dispatch<React.SetStateAction<FormMode>>
}

function ProfileUpdateContent({
  data,
  mode,
  setMode,
}: ProfileUpdateContentProps): React.JSX.Element {
  const navigate = useNavigate()
  const [allowPasswordChange, setAllowPasswordChange] = React.useState(false)
  const { data: groups } = useSuspenseQuery(userMetadataGroupsQueryOptions())

  const { form, isPending, onSubmit } = useMutationForm({
    validator: AccountProfileFormValidator,
    // The owner edits only the `selfEdit` fields: the rest neither fails nor goes.
    composeResolver: (base) =>
      withMetadataValidation(base, groups, true, (values) => values.metadata),
    defaults: profileToFormValues(data, groups),
    fields: PROFILE_UPDATE_FORM_FIELDS,
    mutation: useProfileUpdateMutation,
    error: m.profile_update_error(),
    payload: (values: ProfileUpdateFormValues) => {
      const payload: AccountProfileUpdatePayload = {
        name: values.name.trim(),
        email: values.email.trim(),
        allowPasswordChange,
        notificationsEnabled: values.notificationsEnabled,
        metadata: metadataPayload(values.metadata, groups, true),
      }

      if (allowPasswordChange) {
        // Nullable in the schema: empty means "do not touch", and
        // `convertEmptyStringsToNull` already turned the input `''` into `null`.
        payload.currentPassword = values.currentPassword?.trim() ?? ''
        payload.newPassword = values.newPassword ?? ''
      }

      // Changing the e-mail also costs the current password on the server: without sending it, the
      // change returns 422 and the user does not understand what is missing.
      if (!allowPasswordChange && payload.email !== data.email) {
        payload.currentPassword = values.currentPassword?.trim() ?? ''
      }

      return payload
    },
    async onSuccess(saved, _values, { client }) {
      // Changing the password ends every session (the backend bumps the
      // `sessionVersion`). Refetching `/profile` got 401 and `request()`
      // reloaded the sign-in over the toast. Here the exit is explicit: the
      // toast stays (router navigation, not a reload) and sign-in opens.
      if (allowPasswordChange) {
        toast.success(m.profile_detail_profile_updated(), {
          description: m.profile_detail_password_changed_sign_again_new(),
        })
        client.clear()
        void navigate({ to: '/', replace: true })
        return
      }

      // The account also lives in `/authentication/accounts`: the accounts menu
      // showed the old name until F5.
      await invalidateResources(client, [['profile'], ['accounts']])
      // A new e-mail only waits for the link sent to it: the account keeps the
      // current one (`backend.md` §5.7 item 7), and the toast says where to look.
      const pendingEmail = _values.email.trim()
      let description = m.profile_detail_profile_data_updated_successfully()
      if (pendingEmail !== saved.email) {
        description = m.profile_detail_email_confirmation_sent({
          email: pendingEmail,
        })
      }
      toast.success(m.profile_detail_profile_updated(), { description })

      // With what was saved, not a bare `reset()`: that one went back to the
      // first render values, and reopening the edit showed the old name and e-mail
      // (doc: react-hook-form.com/docs/useform/reset).
      form.reset(profileToFormValues(saved, groups))
      setMode('show')
      setAllowPasswordChange(false)
    },
  })

  return (
    <>
      {mode === 'show' && (
        <div className="flex-1 flex flex-col min-h-0 overflow-auto">
          <ProfileView
            data={data}
            groups={groups}
          />
        </div>
      )}

      {mode === 'show' && (
        <FormShellFooter>
          <FormShellDiscard>{m.common_back()}</FormShellDiscard>
        </FormShellFooter>
      )}

      {mode === 'edit' && (
        <FormShellForm
          className="min-h-0 overflow-auto"
          data-testid="profile-update-form"
          onSubmit={detached(onSubmit)}
        >
          <ProfileFields
            form={form}
            isPending={isPending}
            mode={mode}
            allowPasswordChange={allowPasswordChange}
            onAllowPasswordChangeChange={setAllowPasswordChange}
            groupData={data.group}
            currentEmail={data.email}
            metadataGroups={groups}
          />
        </FormShellForm>
      )}

      {mode === 'edit' && (
        <FormShellFooter>
          <FormShellDiscard
            data-testid="profile-update-cancel-btn"
            pending={isPending}
            onClick={() => {
              form.reset()
              setMode('show')
              setAllowPasswordChange(false)
            }}
          />
          <FormShellSubmit
            data-testid="profile-update-submit-btn"
            pending={isPending}
          />
        </FormShellFooter>
      )}
    </>
  )
}
