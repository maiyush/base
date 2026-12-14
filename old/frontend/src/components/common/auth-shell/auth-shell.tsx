import type * as React from 'react'
import type { Control, FieldPath, FieldValues } from 'react-hook-form'

import { FieldText } from '#/components/common/dynamic-table'
import { Logo, MAIN_CONTENT_ID, SkipLink } from '#/components/common/layout'
import { SubmitButton } from '#/components/common/submit-button'
import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { cn } from '#/lib/cn'
import type { Merge } from '@lowcodejs/shared'

import { BrandPanel } from './brand-panel'
import { InputPassword } from './input-password'

type AuthShellProps = {
  readonly children: React.ReactNode
  readonly contentClassName?: string
}

export function AuthShell({
  children,
  contentClassName,
}: AuthShellProps): React.JSX.Element {
  return (
    <div
      data-slot="auth-shell"
      className="min-h-svh lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]"
    >
      <SkipLink />
      <BrandPanel className="hidden lg:flex" />

      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="relative flex min-h-svh flex-col items-center justify-center gap-8 px-4 py-10 sm:px-6 lg:min-h-0 lg:py-16"
      >
        {/* The `lg:hidden` on the wrapper, not on `Logo`: there it lost to the
            dark image `dark:block`, and the dark desktop showed two
            logos (this one and the brand panel one). */}
        <div className="lg:hidden">
          <Logo className="h-7 w-auto" />
        </div>

        <div
          className={cn('animate-rise-in w-full max-w-md', contentClassName)}
        >
          {children}
        </div>
      </main>
    </div>
  )
}

type AuthFieldProps<TFieldValues extends FieldValues> = {
  readonly control: Control<TFieldValues>
  readonly name: FieldPath<TFieldValues>
  readonly label: string
  readonly testId?: string
}

type AuthInputFieldProps<TFieldValues extends FieldValues> = Merge<
  AuthFieldProps<TFieldValues>,
  {
    readonly icon: React.ReactNode
    readonly placeholder: string
    readonly type?: 'text' | 'email'
    /** Strips spaces while typing (e-mail). */
    readonly trim?: boolean
  }
>

/**
 * Text field with an icon of the authentication and setup screens: label,
 * input with the icon in front and the field error.
 */
export function AuthInputField<TFieldValues extends FieldValues>({
  control,
  name,
  label,
  testId,
  icon,
  placeholder,
  type,
  trim = false,
}: AuthInputFieldProps<TFieldValues>): React.JSX.Element {
  let transform: ((value: string) => string) | undefined = undefined
  if (trim) transform = (value): string => value.trim()

  return (
    <AppField
      name={name}
      control={control}
    >
      <FieldText
        slot="auth-input-field"
        testId={testId ?? `${name}-input`}
        label={label}
        type={type}
        placeholder={placeholder}
        icon={icon}
        onChangeTransform={transform}
      />
    </AppField>
  )
}

type AuthPasswordFieldProps<TFieldValues extends FieldValues> = Merge<
  AuthFieldProps<TFieldValues>,
  {
    /** What the button shows and hides: "senha", "confirmação de senha". */
    readonly subject: string
    readonly toggleTestId: string
  }
>

/** Password field of the authentication and setup screens. */
export function AuthPasswordField<TFieldValues extends FieldValues>({
  control,
  name,
  label,
  testId,
  subject,
  toggleTestId,
}: AuthPasswordFieldProps<TFieldValues>): React.JSX.Element {
  return (
    <AppField
      name={name}
      control={control}
    >
      <AuthPasswordControl
        label={label}
        testId={testId}
        subject={subject}
        toggleTestId={toggleTestId}
      />
    </AppField>
  )
}

/** The password input bound to the field of the surrounding `AppField`. */
function AuthPasswordControl({
  label,
  testId,
  subject,
  toggleTestId,
}: {
  readonly label: string
  readonly testId?: string
  readonly subject: string
  readonly toggleTestId: string
}): React.JSX.Element {
  const { field, isInvalid, errors, errorId, describedBy } =
    useFieldValidation<string>('AuthPasswordField')
  const { ref: inputRef } = field
  return (
    <Field data-invalid={isInvalid}>
      <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
      <InputPassword
        data-testid={testId}
        // RHF focuses the first invalid field on submit through this ref
        // (frontend.md §4, `shouldFocusError`).
        ref={inputRef}
        id={field.name}
        name={field.name}
        value={field.value}
        onBlur={field.onBlur}
        onChange={(e) => field.onChange(e.target.value)}
        aria-invalid={isInvalid}
        aria-describedby={describedBy}
        subject={subject}
        toggleTestId={toggleTestId}
      />
      {isInvalid && (
        <FieldError
          id={errorId}
          errors={errors}
        />
      )}
    </Field>
  )
}

type AuthSubmitButtonProps = {
  readonly isPending: boolean
  /** A block besides the submit in progress (e.g. incomplete code). */
  readonly disabled?: boolean
  readonly testId?: string
  readonly children: React.ReactNode
}

/** The submit button of the authentication screens and the setup steps. */
export function AuthSubmitButton({
  isPending,
  disabled = false,
  testId,
  children,
}: AuthSubmitButtonProps): React.JSX.Element {
  return (
    <SubmitButton
      data-testid={testId}
      className="w-full"
      pending={isPending}
      disabled={disabled}
    >
      {children}
    </SubmitButton>
  )
}
