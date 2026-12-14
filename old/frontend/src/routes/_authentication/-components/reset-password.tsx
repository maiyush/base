import { useRouter } from '@tanstack/react-router'
import React from 'react'
import { toast } from 'sonner'

import {
  AuthPasswordField,
  AuthSubmitButton,
} from '#/components/common/auth-shell'
import { Field, FieldDescription, FieldGroup } from '#/components/ui/field'
import { useMutationForm } from '#/hooks/use-mutation-form'
import { useAuthenticationResetPasswordMutation } from '#/integrations/tanstack-query/mutations/user'
import { guardSubmit } from '#/lib/form-errors'
import { m } from '#/paraglide/messages.js'
import {
  confirmed,
  requiredText,
  resetPasswordBody,
  z,
} from '@lowcodejs/shared'

import { BackToSignInLink } from './forgot-password'

/**
 * The new password screen: the API body (`resetPasswordBody`) plus
 * `confirmPassword`, a screen guard.
 */
export const UserResetPasswordFormValidator = confirmed(
  z.object({ ...resetPasswordBody(), confirmPassword: requiredText() }),
  'password',
  'confirmPassword',
)

export function ResetPasswordPage(): React.JSX.Element {
  const router = useRouter()

  const { form, isPending, onSubmit } = useMutationForm({
    validator: UserResetPasswordFormValidator,
    defaults: {
      password: '',
      confirmPassword: '',
    },
    fields: ['password', 'confirmPassword'],
    mutation: useAuthenticationResetPasswordMutation,
    error: m.auth_reset_password_error(),
    payload: (value) => ({ password: value.password }),
    onSuccess() {
      toast.success(m.auth_reset_password_password_reset(), {
        description: m.auth_reset_password_sign_new_password(),
      })
      void router.navigate({ to: '/', replace: true })
    },
  })

  return (
    <div
      data-testid="forgot-password-reset-page"
      className="flex flex-col gap-6"
    >
      <form
        method="post"
        data-testid="forgot-password-new-password-form"
        onSubmit={guardSubmit(onSubmit)}
      >
        <FieldGroup>
          <div className="flex flex-col gap-2 text-left">
            <h1 className="heading-card">
              {m.auth_reset_password_reset_password()}
            </h1>
            <FieldDescription>
              {m.auth_reset_password_create_new_password_account()}
            </FieldDescription>
          </div>

          <AuthPasswordField
            control={form.control}
            name="password"
            label={m.auth_reset_password_new_password()}
            testId="forgot-password-password-input"
            subject="senha"
            toggleTestId="forgot-password-password-toggle-btn"
          />

          <AuthPasswordField
            control={form.control}
            name="confirmPassword"
            label={m.auth_reset_password_confirm_new_password()}
            testId="forgot-password-confirm-password-input"
            subject={m.auth_password_confirmation_subject()}
            toggleTestId="forgot-password-confirm-password-toggle-btn"
          />

          <Field>
            <AuthSubmitButton
              testId="forgot-password-submit-btn"
              isPending={isPending}
            >
              {m.auth_reset_password_reset_password()}
            </AuthSubmitButton>

            <FieldDescription className="text-center">
              <BackToSignInLink />
            </FieldDescription>
          </Field>
        </FieldGroup>
      </form>
    </div>
  )
}
