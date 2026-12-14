import { WarningCircleIcon } from '@phosphor-icons/react'

import { Alert, AlertDescription } from '#/components/ui/alert'
import {
  Field,
  FieldError,
  FieldLabel,
  FieldRequiredMark,
  FieldTitle,
} from '#/components/ui/field'
import { useTableReadPaginatedInfinite } from '#/hooks/tanstack-query/use-table-read-paginated-infinite'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { m } from '#/paraglide/messages.js'

import { TableCombobox } from '../table-selectors/table-combobox'

type TableComboboxFieldProps = {
  readonly label: string
  readonly placeholder?: string
  readonly disabled?: boolean
  readonly required?: boolean
}

export function TableComboboxField({
  label,
  placeholder,
  disabled,
  required,
}: TableComboboxFieldProps): React.JSX.Element {
  const { field, isInvalid, errors } =
    useFieldValidation<string>('TableComboboxField')

  const { data, status } = useTableReadPaginatedInfinite({ perPage: 1 })
  const firstPage = data?.pages?.[0]

  if (status === 'success' && firstPage?.meta.total === 0) {
    return (
      <Field
        data-slot="table-combobox-field"
        data-testid="table-combobox-field"
      >
        <FieldTitle>
          {label} {required && <FieldRequiredMark />}
        </FieldTitle>
        <Alert variant="warning">
          <WarningCircleIcon />
          <AlertDescription>
            {m.kit_table_combobox_field_there_no_configured_tables_yet()}
          </AlertDescription>
        </Alert>
      </Field>
    )
  }

  return (
    <Field
      data-slot="table-combobox-field"
      data-testid="table-combobox-field"
      data-invalid={isInvalid}
    >
      <FieldLabel htmlFor={field.name}>
        {label} {required && <FieldRequiredMark />}
      </FieldLabel>
      <TableCombobox
        id={field.name}
        required={required}
        disabled={disabled}
        value={field.value}
        onValueChange={(value) => {
          field.onChange(value)
        }}
        placeholder={placeholder}
      />
      {isInvalid && <FieldError errors={errors} />}
    </Field>
  )
}
