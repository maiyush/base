import * as React from 'react'

import { SingleDatepicker } from '#/components/common/datepicker'
import type { DatepickerValue } from '#/components/common/datepicker'
import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { isValidDate, readFieldDate, writeFieldDate } from '#/lib/date-only'
import { m } from '#/paraglide/messages.js'

type TableFieldDateDefaultValueProps = {
  readonly label?: string
  readonly disabled?: boolean
}

export function TableFieldDateDefaultValue({
  label = m.kit_table_field_date_default_value_default_value(),
  disabled,
}: TableFieldDateDefaultValueProps): React.JSX.Element {
  const { field, isInvalid, errors } = useFieldValidation<string>(
    'TableFieldDateDefaultValue',
  )

  const value = field.value ?? ''

  let dateValue = null
  if (value) {
    // A default value is a day: the same day in any time zone (`lib/format-date`).
    const parsed = readFieldDate(value, null)
    if (isValidDate(parsed)) {
      dateValue = { startDate: parsed, endDate: parsed }
    }
  }

  const handleChange = (val: DatepickerValue | null): void => {
    if (val && val.startDate) {
      field.onChange(writeFieldDate(val.startDate, null))
    } else {
      field.onChange('')
    }
    field.onBlur()
  }

  return (
    <Field
      data-slot="table-field-date-default-value"
      data-testid="table-field-date-default-value"
      data-invalid={isInvalid}
    >
      <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
      <SingleDatepicker
        id={field.name}
        data-testid="table-field-date-default-value-picker"
        value={dateValue}
        onChange={handleChange}
        displayFormat="dd/MM/yyyy"
        placeholder={m.kit_table_field_date_default_value_no_default_value()}
        disabled={disabled}
        className="data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50"
      />
      {isInvalid && <FieldError errors={errors} />}
    </Field>
  )
}
