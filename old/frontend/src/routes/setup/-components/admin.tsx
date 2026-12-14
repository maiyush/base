import { EnvelopeIcon, ShieldCheckIcon, UserIcon } from '@phosphor-icons/react'
import React from 'react'

import {
  AuthInputField,
  AuthPasswordField,
  AuthSubmitButton,
} from '#/components/common/auth-shell'
import { Field, FieldGroup } from '#/components/ui/field'
import { useSetupSubmitAdminMutation } from '#/integrations/tanstack-query/mutations/setting'
import { guardSubmit } from '#/lib/form-errors'
import { m } from '#/paraglide/messages.js'
import { SetupStepSubmitAdminValidator } from '@lowcodejs/shared'

import { SetupStepCard, useSetupStepForm } from './setup-step'

export function SetupAdminPage(): React.JSX.Element {
  const { form, isPending, onSubmit } = useSetupStepForm({
    validator: SetupStepSubmitAdminValidator,
    defaults: {
      name: '',
      email: '',
      password: '',
      confirmPassword: '',
    },
    fields: ['name', 'email', 'password', 'confirmPassword'],
    mutation: useSetupSubmitAdminMutation,
    error: m.setup_admin_error(),
    message: m.setup_admin_success(),
    payload: (values) => values,
  })

  return (
    <SetupStepCard
      icon={ShieldCheckIcon}
      title={m.setup_admin_create_administrator()}
      description={m.setup_admin_create_main_administrator_account_platform()}
      onSubmit={guardSubmit(onSubmit)}
    >
      <FieldGroup>
        <AuthInputField
          control={form.control}
          name="name"
          label={m.common_name()}
          type="text"
          placeholder={m.setup_admin_administrator_name()}
          icon={<UserIcon />}
        />

        <AuthInputField
          control={form.control}
          name="email"
          label={m.setup_admin_email()}
          type="email"
          placeholder="email@exemplo.com"
          icon={<EnvelopeIcon />}
          trim
        />

        <AuthPasswordField
          control={form.control}
          name="password"
          label={m.common_password()}
          subject="senha"
          toggleTestId="setup-admin-password-toggle"
        />

        <AuthPasswordField
          control={form.control}
          name="confirmPassword"
          label={m.setup_admin_confirm_password()}
          subject={m.auth_password_confirmation_subject()}
          toggleTestId="setup-admin-confirm-password-toggle"
        />

        <Field>
          <AuthSubmitButton isPending={isPending}>
            {m.setup_admin_create_continue()}
          </AuthSubmitButton>
        </Field>
      </FieldGroup>
    </SetupStepCard>
  )
}
