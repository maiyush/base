import {
  Field,
  FieldError,
  FieldLabel,
  FieldRequiredMark,
} from '#/components/ui/field'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'

import { TableMultiSelect } from '../table-selectors/table-multi-select'

type FieldTableMultiSelectProps = {
  readonly label: string
  readonly placeholder?: string
  readonly disabled?: boolean
  readonly required?: boolean
  readonly allowedTableIds?: Array<string>
}

export function FieldTableMultiSelect({
  label,
  placeholder,
  disabled,
  required,
  allowedTableIds,
}: FieldTableMultiSelectProps): React.JSX.Element {
  const { field, isInvalid, errors, errorId } = useFieldValidation<
    Array<string>
  >('FieldTableMultiSelect')

  return (
    <Field
      data-slot="field-table-multi-select"
      data-testid="field-table-multi-select"
      data-invalid={isInvalid}
    >
      <FieldLabel htmlFor={field.name}>
        {label} {required && <FieldRequiredMark />}
      </FieldLabel>
      <TableMultiSelect
        id={field.name}
        required={required}
        data-testid="field-table-multi-select"
        disabled={disabled}
        value={field.value}
        onValueChange={(value) => {
          field.onChange(value)
        }}
        placeholder={placeholder}
        allowedTableIds={allowedTableIds}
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
