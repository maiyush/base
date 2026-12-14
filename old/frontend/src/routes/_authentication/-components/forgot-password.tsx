import { ArrowLeftIcon, EnvelopeIcon } from '@phosphor-icons/react'
import { Link, useRouter } from '@tanstack/react-router'
import React from 'react'
import { toast } from 'sonner'

import {
  AuthInputField,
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
import { useAuthenticationRequestCodeMutation } from '#/integrations/tanstack-query/mutations/user'
import { guardSubmit } from '#/lib/form-errors'
import { m } from '#/paraglide/messages.js'
import { AuthenticationSessionRequestCodeValidator } from '@lowcodejs/shared'

/** The "Voltar para o login" of the password recovery screens. */
export function BackToSignInLink(): React.JSX.Element {
  return (
    <Link
      to="/"
      className="inline-flex items-center gap-1"
    >
      <ArrowLeftIcon className="size-3" />
      {m.auth_forgot_password_back_sign()}
    </Link>
  )
}

export function ForgotPasswordPage(): React.JSX.Element {
  const router = useRouter()

  const { form, isPending, onSubmit } = useMutationForm({
    validator: AuthenticationSessionRequestCodeValidator,
    defaults: { email: '' },
    fields: ['email'],
    mutation: useAuthenticationRequestCodeMutation,
    error: m.auth_forgot_password_error(),
    retry: false,
    payload: (values) => values,
    onSuccess(_data, values) {
      toast.success(m.auth_forgot_password_code_sent(), {
        description: m.auth_forgot_password_check_email_code(),
      })
      void router.navigate({
        to: '/forgot-password/validate-code',
        state: { recoveryEmail: values.email },
      })
    },
  })

  return (
    <div
      data-testid="forgot-password-page"
      className="flex flex-col gap-6"
    >
      <Card className="border-0 shadow-none">
        <CardHeader>
          <CardTitle className="heading-card">
            {m.auth_forgot_password_recover_password()}
          </CardTitle>
          <CardDescription className="text-pretty">
            {m.auth_forgot_password_enter_email_receive_verification_code()}
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form
            method="post"
            data-testid="forgot-password-email-form"
            onSubmit={guardSubmit(onSubmit)}
          >
            <FieldGroup>
              <AuthInputField
                control={form.control}
                name="email"
                label="E-mail"
                testId="forgot-password-email-input"
                type="email"
                placeholder="exemplo@mail.com"
                icon={<EnvelopeIcon />}
                trim
              />

              <Field>
                <AuthSubmitButton
                  testId="forgot-password-send-btn"
                  isPending={isPending}
                >
                  {m.auth_forgot_password_send_code()}
                </AuthSubmitButton>
              </Field>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>

      <div className="text-center text-sm">
        <FieldDescription>
          <BackToSignInLink />
        </FieldDescription>
      </div>
    </div>
  )
}
