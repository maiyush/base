import { GroupCombobox } from '#/components/common/selectors'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldRequiredMark,
} from '#/components/ui/field'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'

type FieldGroupComboboxProps = {
  readonly label: string
  readonly placeholder?: string
  readonly disabled?: boolean
  readonly required?: boolean
  /** Ajuda sob o seletor, quando o rotulo sozinho nao diz o efeito da escolha. */
  readonly description?: string
}

export function FieldGroupCombobox({
  label,
  placeholder,
  disabled,
  required,
  description,
}: FieldGroupComboboxProps): React.JSX.Element {
  const { field, isInvalid, errors, errorId } =
    useFieldValidation<string>('FieldGroupCombobox')

  return (
    <Field
      data-slot="field-group-combobox"
      data-testid="field-group-combobox"
      data-invalid={isInvalid}
    >
      <FieldLabel htmlFor={field.name}>
        {label} {required && <FieldRequiredMark />}
      </FieldLabel>
      <GroupCombobox
        id={field.name}
        required={required}
        data-testid="field-group-combobox"
        disabled={disabled}
        value={field.value}
        onValueChange={(value) => {
          field.onChange(value)
        }}
        placeholder={placeholder}
        aria-label={label}
      />
      {description && <FieldDescription>{description}</FieldDescription>}
      {isInvalid && (
        <FieldError
          id={errorId}
          errors={errors}
        />
      )}
    </Field>
  )
}
