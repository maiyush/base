import { ArrowLeftIcon } from '@phosphor-icons/react'
import { Link, useLocation, useRouter } from '@tanstack/react-router'
import type React from 'react'
import { useWatch } from 'react-hook-form'
import { toast } from 'sonner'

import { AuthSubmitButton } from '#/components/common/auth-shell'
import { Button } from '#/components/ui/button'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from '#/components/ui/input-otp'
import { Spinner } from '#/components/ui/spinner'
import { useMutationForm } from '#/hooks/use-mutation-form'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import {
  useAuthenticationRequestCodeMutation,
  useAuthenticationValidateCodeMutation,
} from '#/integrations/tanstack-query/mutations/user'
import { errorId, invalidProps } from '#/lib/form-a11y'
import { guardSubmit } from '#/lib/form-errors'
import { handleApiError } from '#/lib/handle-api-error'
import { m } from '#/paraglide/messages.js'
import { AuthenticationSessionValidateCodeValidator } from '@lowcodejs/shared'

/**
 * The code screen: the `code` of the API body; the `email` comes from the
 * previous step, kept by the screen.
 */
export const UserValidateCodeFormValidator =
  AuthenticationSessionValidateCodeValidator.pick({ code: true })

/**
 * Digits of the recovery code. Mirrors the backend `RECOVERY_CODE_DIGITS`
 * (`request-code.use-case.ts`); the code went from six to eight digits and the
 * field must fit what the e-mail brings.
 */
const RECOVERY_CODE_DIGITS = 8

/** The token errors that belong to the code field, by API `code`. */
const CODE_ERRORS: Readonly<Record<string, (() => string) | undefined>> = {
  VALIDATION_TOKEN_NOT_FOUND: m.auth_validate_code_invalid,
  VALIDATION_TOKEN_EXPIRED: m.auth_validate_code_expired,
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@')
  if (local === undefined || !domain || local.length <= 2) return email
  const visible = local.slice(0, 2)
  const masked = '*'.repeat(Math.min(local.length - 2, 4))
  return `${visible}${masked}@${domain}`
}

export function ValidateCodePage(): React.JSX.Element {
  const router = useRouter()
  // The route `beforeLoad` redirects when the email did not come, so here it
  // always exists -- the `''` default closes the type without asserting anything with `as`.
  const email = useLocation({
    select: (location) => location.state.recoveryEmail ?? '',
  })

  const { form, isPending, onSubmit } = useMutationForm({
    validator: UserValidateCodeFormValidator,
    defaults: { code: '' },
    fields: ['code'],
    mutation: useAuthenticationValidateCodeMutation,
    error: m.auth_validate_code_error(),
    retry: false,
    payload: (values) => ({ code: values.code, email }),
    onSuccess() {
      toast.success(m.auth_validate_code_code_validated(), {
        description: m.auth_validate_code_set_new_password(),
      })
      void router.navigate({
        to: '/forgot-password/reset-password',
      })
    },
    handleError(error, target) {
      const message = CODE_ERRORS[error.code]
      if (!message) return false
      target.setError('code', { type: 'server', message: message() })
      return true
    },
  })
  const codeValue = useWatch({ control: form.control, name: 'code' })

  const resendMutation = useAuthenticationRequestCodeMutation({
    onSuccess() {
      toast.success(m.auth_validate_code_code_resent(), {
        description: m.auth_validate_code_check_email(),
      })
      form.reset({ code: '' })
    },
    onError(error) {
      handleApiError(error, {
        context: m.feedback_validate_code_error_resending_code(),
      })
    },
  })

  function handleResend(): void {
    resendMutation.mutate({ email })
  }

  const isResending = resendMutation.status === 'pending'

  return (
    <div
      data-testid="forgot-password-code-page"
      className="flex flex-col gap-6"
    >
      <form
        method="post"
        data-testid="forgot-password-code-form"
        onSubmit={guardSubmit(onSubmit)}
      >
        <FieldGroup>
          <div className="flex flex-col gap-2 text-left">
            <h1 className="heading-card">
              {m.auth_validate_code_verify_code()}
            </h1>
            <FieldDescription>
              {m.auth_validate_code_enter_digit_code_sent({
                RECOVERY_CODE_DIGITS,
              })}{' '}
              <span className="text-foreground font-medium">
                {maskEmail(email)}
              </span>
            </FieldDescription>
          </div>

          <AppField
            name="code"
            control={form.control}
          >
            <FieldRecoveryCode />
          </AppField>

          <Field>
            <AuthSubmitButton
              testId="forgot-password-verify-btn"
              isPending={isPending}
              disabled={codeValue.length < RECOVERY_CODE_DIGITS}
            >
              {m.auth_validate_code_verify_code()}
            </AuthSubmitButton>
          </Field>

          <FieldDescription className="text-center">
            {m.auth_validate_code_didnt_receive_code()}{' '}
            <Button
              type="button"
              variant="link"
              className="h-auto p-0 align-baseline font-normal text-inherit underline underline-offset-2"
              disabled={isResending}
              onClick={handleResend}
            >
              {isResending && <Spinner data-icon="inline-start" />}
              {m.auth_validate_code_resend()}
            </Button>
          </FieldDescription>

          <FieldDescription className="text-center">
            <Link
              to="/forgot-password"
              className="inline-flex items-center gap-1 underline underline-offset-2"
            >
              <ArrowLeftIcon className="size-3" />
              {m.common_back()}
            </Link>
          </FieldDescription>
        </FieldGroup>
      </form>
    </div>
  )
}

/** The recovery code, one slot per digit. */
function FieldRecoveryCode(): React.JSX.Element {
  const { field, isInvalid, errors } =
    useFieldValidation<string>('FieldRecoveryCode')
  return (
    <Field data-invalid={isInvalid}>
      <FieldLabel htmlFor="recovery-code">
        {m.auth_validate_code_verification_code()}
      </FieldLabel>
      <div className="flex justify-center">
        <InputOTP
          id="recovery-code"
          data-testid="forgot-password-otp-input"
          maxLength={RECOVERY_CODE_DIGITS}
          value={field.value}
          {...invalidProps(isInvalid, 'recovery-code')}
          onChange={field.onChange}
          onBlur={field.onBlur}
        >
          <InputOTPGroup>
            {Array.from({ length: RECOVERY_CODE_DIGITS }).map(
              (_slot, index) => (
                <InputOTPSlot
                  key={index}
                  index={index}
                  aria-invalid={isInvalid}
                />
              ),
            )}
          </InputOTPGroup>
        </InputOTP>
      </div>
      {isInvalid && (
        <FieldError
          id={errorId('recovery-code')}
          errors={errors}
        />
      )}
    </Field>
  )
}
