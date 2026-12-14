import { SingleDatepicker } from '#/components/common/datepicker'
import { Field, FieldError } from '#/components/ui/field'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { cn } from '#/lib/cn'
import { readFieldDate, writeFieldDate } from '#/lib/date-only'
import { FIELD_FORMAT } from '#/lib/entity'
import { DATE_FORMAT_OPTIONS } from '#/lib/labels'
import type { WorkspaceFieldShowResponse as FieldRecord } from '@lowcodejs/shared'

import { TableRowFieldLabel } from './table-row-field-label'

type TableRowDateFieldProps = {
  readonly field: FieldRecord
  readonly disabled?: boolean
}

export function TableRowDateField({
  field,
  disabled,
}: TableRowDateFieldProps): React.JSX.Element {
  const {
    field: formField,
    isInvalid,
    errors,
    errorId,
  } = useFieldValidation<string>('TableRowDateField')

  const formatString = field.format ?? FIELD_FORMAT.DD_MM_YYYY
  let dateValue = null
  if (formField.value) {
    // Date only: the saved day, without the browser time zone pulling it to the day before.
    const day = readFieldDate(formField.value, formatString)
    dateValue = { startDate: day, endDate: day }
  }

  return (
    <Field
      data-slot="table-row-date-field"
      data-testid="table-row-date-input"
      data-invalid={isInvalid}
    >
      <TableRowFieldLabel
        field={field}
        htmlFor={formField.name}
      />
      <SingleDatepicker
        id={formField.name}
        value={dateValue}
        onChange={(value) => {
          let next = ''
          if (value?.startDate) {
            next = writeFieldDate(value.startDate, formatString)
          }
          formField.onChange(next)
        }}
        displayFormat={formatString}
        // The format label in pt-BR ("DD/MM/AAAA hh:mm:ss"), not the uppercase token
        // mask ("DD/MM/YYYY HH:MM:SS").
        placeholder={
          DATE_FORMAT_OPTIONS.find((option) => option.value === formatString)
            ?.label ?? 'DD/MM/AAAA'
        }
        disabled={disabled}
        className={cn(disabled && 'pointer-events-none opacity-50')}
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
