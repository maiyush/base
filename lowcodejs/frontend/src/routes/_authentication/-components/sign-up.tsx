import { EnvelopeIcon, UserIcon } from '@phosphor-icons/react'
import { Link, useRouter } from '@tanstack/react-router'
import React from 'react'

import {
  AuthInputField,
  AuthPasswordField,
  AuthSubmitButton,
} from '#/components/common/auth-shell'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { Field, FieldDescription, FieldGroup } from '#/components/ui/field'
import { useMutationForm } from '#/hooks/use-mutation-form'
import { useAuthenticationSignUpMutation } from '#/integrations/tanstack-query/mutations/user'
import { guardSubmit } from '#/lib/form-errors'
import { m } from '#/paraglide/messages.js'
import { confirmed, requiredText, signUpBody, z } from '@lowcodejs/shared'

/**
 * The sign-up screen: the API body (`signUpBody`) plus `confirmPassword`, a
 * screen guard the API does not declare. The confirmation reports on its own
 * field, which is what makes the error mark the second input.
 */
export const UserSignUpFormValidator = confirmed(
  z.object({ ...signUpBody(), confirmPassword: requiredText() }),
  'password',
  'confirmPassword',
)

export function SignUpPage(): React.JSX.Element {
  const router = useRouter()

  const { form, isPending, onSubmit } = useMutationForm({
    validator: UserSignUpFormValidator,
    defaults: {
      name: '',
      email: '',
      password: '',
      confirmPassword: '',
    },
    fields: ['name', 'email', 'password', 'confirmPassword'],
    mutation: useAuthenticationSignUpMutation,
    error: m.auth_sign_up_error(),
    payload: ({ confirmPassword, ...data }) => data,
    // An already registered e-mail returns no error: the API answers the same as a new
    // sign-up, so as not to reveal who has an account (`docs/DECISIONS.md` #14).
    onSuccess() {
      void router.navigate({ to: '/sign-up/success' })
    },
  })

  return (
    <div
      data-testid="sign-up-page"
      className="flex flex-col gap-6"
    >
      <Card className="border-0 shadow-none">
        <CardHeader>
          <CardTitle className="heading-card">
            {m.auth_sign_up_sign_up()}
          </CardTitle>
          <CardDescription className="text-pretty">
            {m.auth_sign_up_create_account_access_platform()}
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form
            method="post"
            data-testid="sign-up-form"
            onSubmit={guardSubmit(onSubmit)}
          >
            <FieldGroup>
              <AuthInputField
                control={form.control}
                name="name"
                label={m.common_name()}
                testId="sign-up-name-input"
                type="text"
                placeholder={m.auth_sign_up_full_name()}
                icon={<UserIcon />}
              />
              <AuthInputField
                control={form.control}
                name="email"
                label="E-mail"
                testId="sign-up-email-input"
                type="email"
                placeholder="exemplo@mail.com"
                icon={<EnvelopeIcon />}
              />
              <AuthPasswordField
                control={form.control}
                name="password"
                label={m.common_password()}
                testId="sign-up-password-input"
                subject="senha"
                toggleTestId="sign-up-password-toggle-btn"
              />
              <AuthPasswordField
                control={form.control}
                name="confirmPassword"
                label={m.auth_sign_up_confirm_password()}
                testId="sign-up-confirm-password-input"
                subject={m.auth_password_confirmation_subject()}
                toggleTestId="sign-up-confirm-password-toggle-btn"
              />
              <Field>
                <AuthSubmitButton
                  testId="sign-up-submit-btn"
                  isPending={isPending}
                >
                  {m.auth_sign_up_create_account()}
                </AuthSubmitButton>
              </Field>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>

      <div className="text-center text-sm">
        <FieldDescription>
          {m.auth_sign_up_already_have_account()}{' '}
          <Link
            to="/"
            data-testid="sign-in-link"
            className="underline underline-offset-2"
          >
            {m.auth_sign_up_sign()}
          </Link>
        </FieldDescription>
      </div>
    </div>
  )
}
