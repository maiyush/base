import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldRequiredMark,
} from '#/components/ui/field'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'

import { SecretInput } from './secret-input'

type FieldSecretProps = {
  readonly label: string
  readonly placeholder?: string
  readonly description?: React.ReactNode
  readonly disabled?: boolean
  readonly required?: boolean
  readonly autoComplete?: string
  /** Accessible name of the show/hide button, by the state. */
  readonly toggleLabel: (show: boolean) => string
  readonly testId?: string
  readonly toggleTestId?: string
}

/** A secret (password, key, token) bound to the form, with show/hide. */
export function FieldSecret({
  label,
  placeholder,
  description,
  disabled,
  required,
  autoComplete,
  toggleLabel,
  testId,
  toggleTestId,
}: FieldSecretProps): React.JSX.Element {
  const { field, isInvalid, errors, errorId, describedBy } = useFieldValidation<
    string | null
  >('FieldSecret')
  const { ref: inputRef } = field
  return (
    <Field
      data-slot="field-secret"
      data-invalid={isInvalid}
    >
      <FieldLabel htmlFor={field.name}>
        {label}
        {required && <FieldRequiredMark />}
      </FieldLabel>
      {description && <FieldDescription>{description}</FieldDescription>}
      <SecretInput
        data-testid={testId}
        ref={inputRef}
        toggleLabel={toggleLabel}
        toggleTestId={toggleTestId}
        disabled={disabled}
        id={field.name}
        name={field.name}
        placeholder={placeholder}
        autoComplete={autoComplete}
        value={field.value ?? ''}
        onBlur={field.onBlur}
        onChange={(e) => field.onChange(e.target.value)}
        aria-invalid={isInvalid}
        aria-required={required || undefined}
        aria-describedby={describedBy}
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
