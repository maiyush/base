import { MenuCombobox } from '#/components/common/selectors'
import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'

type FieldMenuComboboxProps = {
  readonly label: string
  readonly placeholder?: string
  readonly disabled?: boolean
  readonly excludeId?: string
}

export function FieldMenuCombobox({
  label,
  placeholder,
  disabled,
  excludeId,
}: FieldMenuComboboxProps): React.JSX.Element {
  const { field, isInvalid, errors } =
    useFieldValidation<string>('FieldMenuCombobox')
  const errorId = `${field.name}-error`

  return (
    <Field
      data-slot="field-menu-combobox"
      data-testid="field-menu-combobox"
      data-invalid={isInvalid}
    >
      <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
      {/* No InputGroup around it: ComboboxInput already is one, and the outer one
          drew the second border. */}
      <MenuCombobox
        id={field.name}
        data-testid="field-menu-combobox"
        disabled={disabled}
        value={field.value}
        onValueChange={(value) => {
          field.onChange(value)
        }}
        placeholder={placeholder}
        excludeId={excludeId}
        className="w-full"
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
