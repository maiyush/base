import {
  Field,
  FieldError,
  FieldLabel,
  FieldRequiredMark,
} from '#/components/ui/field'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { m } from '#/paraglide/messages.js'

import { TableCombobox } from '../table-selectors/table-combobox'

type TableFieldRelationshipTableSelectProps = {
  readonly label: string
  readonly placeholder?: string
  readonly disabled?: boolean
  readonly required?: boolean
  readonly excludeTableSlug?: string
  readonly onTableChange?: (tableSlug: string) => void
}

export function TableFieldRelationshipTableSelect({
  label,
  placeholder = m.kit_table_field_relationship_table_select_select_table(),
  disabled,
  required,
  excludeTableSlug,
  onTableChange,
}: TableFieldRelationshipTableSelectProps): React.JSX.Element {
  const { field, isInvalid, errors } = useFieldValidation<string>(
    'TableFieldRelationshipTableSelect',
  )

  return (
    <Field
      data-slot="table-field-relationship-table-select"
      data-testid="table-field-relationship-table-select"
      data-invalid={isInvalid}
    >
      <FieldLabel htmlFor={field.name}>
        {label}
        {required && <FieldRequiredMark />}
      </FieldLabel>
      <TableCombobox
        id={field.name}
        required={required}
        value={field.value}
        onValueChange={(value, slug) => {
          field.onChange(value)
          if (slug) {
            onTableChange?.(slug)
          }
        }}
        placeholder={placeholder}
        disabled={disabled}
        excludeSlug={excludeTableSlug}
      />
      {isInvalid && <FieldError errors={errors} />}
    </Field>
  )
}
