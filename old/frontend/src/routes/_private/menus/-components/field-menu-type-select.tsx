import {
  Field,
  FieldError,
  FieldLabel,
  FieldRequiredMark,
} from '#/components/ui/field'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { MENU_ITEM_TYPE_OPTIONS } from '#/lib/labels'

type FieldMenuTypeSelectProps = {
  readonly label: string
  readonly placeholder?: string
  readonly disabled?: boolean
  readonly required?: boolean
}

export function FieldMenuTypeSelect({
  label,
  placeholder,
  disabled,
  required,
}: FieldMenuTypeSelectProps): React.JSX.Element {
  const { field, isInvalid, errors } = useFieldValidation<string>(
    'FieldMenuTypeSelect',
  )
  const errorId = `${field.name}-error`

  return (
    <Field
      data-slot="field-menu-type-select"
      data-testid="field-menu-type-select"
      data-invalid={isInvalid}
    >
      <FieldLabel htmlFor={field.name}>
        {label} {required && <FieldRequiredMark />}
      </FieldLabel>
      <Select
        items={MENU_ITEM_TYPE_OPTIONS}
        data-testid="field-menu-type-select"
        disabled={disabled}
        value={field.value}
        aria-label={label}
        onValueChange={(value) => {
          field.onChange(value)
        }}
      >
        <SelectTrigger
          aria-required={required || undefined}
          id={field.name}
        >
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent />
      </Select>
      {isInvalid && (
        <FieldError
          id={errorId}
          errors={errors}
        />
      )}
    </Field>
  )
}
