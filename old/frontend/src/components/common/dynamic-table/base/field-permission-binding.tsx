import { PermissionBindingSelect } from '#/components/common/selectors'
import type { PermissionBindingSubject } from '#/components/common/selectors'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '#/components/ui/field'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import type { PermissionBinding } from '@lowcodejs/shared'

type FieldPermissionBindingProps = {
  readonly label: string
  readonly description?: string
  readonly disabled?: boolean
  readonly subject?: PermissionBindingSubject
}

export function FieldPermissionBinding({
  label,
  description,
  disabled,
  subject,
}: FieldPermissionBindingProps): React.JSX.Element {
  const { field, isInvalid, errors } = useFieldValidation<PermissionBinding>(
    'FieldPermissionBinding',
  )

  return (
    <Field
      data-slot="field-permission-binding"
      data-testid="field-permission-binding"
      data-invalid={isInvalid}
    >
      <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
      {description && <FieldDescription>{description}</FieldDescription>}
      <PermissionBindingSelect
        id={field.name}
        disabled={disabled}
        subject={subject}
        value={field.value}
        onValueChange={(value) => {
          field.onChange(value)
        }}
        aria-label={label}
      />
      {isInvalid && <FieldError errors={errors} />}
    </Field>
  )
}
