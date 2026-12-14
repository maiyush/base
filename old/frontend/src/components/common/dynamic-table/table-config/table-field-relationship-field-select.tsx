import { FieldCombobox } from '#/components/common/selectors'
import {
  Field,
  FieldError,
  FieldLabel,
  FieldRequiredMark,
} from '#/components/ui/field'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { m } from '#/paraglide/messages.js'

type TableFieldRelationshipFieldSelectProps = {
  readonly label: string
  readonly placeholder?: string
  readonly disabled?: boolean
  readonly required?: boolean
  readonly tableSlug: string
  readonly onFieldChange?: (fieldSlug: string) => void
}

export function TableFieldRelationshipFieldSelect({
  label,
  placeholder = m.kit_table_field_relationship_field_select_select_field(),
  disabled,
  required,
  tableSlug,
  onFieldChange,
}: TableFieldRelationshipFieldSelectProps): React.JSX.Element {
  const { field, isInvalid, errors } = useFieldValidation<string>(
    'TableFieldRelationshipFieldSelect',
  )

  return (
    <Field
      data-slot="table-field-relationship-field-select"
      data-testid="table-field-relationship-field-select"
      data-invalid={isInvalid}
    >
      <FieldLabel htmlFor={field.name}>
        {label}
        {required && <FieldRequiredMark />}
      </FieldLabel>
      <FieldCombobox
        id={field.name}
        required={required}
        value={field.value}
        onValueChange={(value, slug) => {
          field.onChange(value)
          if (slug) {
            onFieldChange?.(slug)
          }
        }}
        placeholder={placeholder}
        disabled={disabled}
        tableSlug={tableSlug}
      />
      {isInvalid && <FieldError errors={errors} />}
    </Field>
  )
}
