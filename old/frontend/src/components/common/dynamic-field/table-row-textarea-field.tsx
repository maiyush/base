import { Field, FieldError } from '#/components/ui/field'
import { Textarea } from '#/components/ui/textarea'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceFieldShowResponse as FieldRecord } from '@lowcodejs/shared'

import { TableRowFieldLabel } from './table-row-field-label'

type TableRowTextareaFieldProps = {
  readonly field: FieldRecord
  readonly disabled?: boolean
}

export function TableRowTextareaField({
  field,
  disabled,
}: TableRowTextareaFieldProps): React.JSX.Element {
  const {
    field: formField,
    isInvalid,
    errors,
    errorId,
    describedBy,
  } = useFieldValidation<string>('TableRowTextareaField')

  return (
    <Field
      data-slot="table-row-textarea-field"
      data-testid="table-row-textarea"
      data-invalid={isInvalid}
    >
      <TableRowFieldLabel
        field={field}
        htmlFor={formField.name}
      />
      <Textarea
        data-testid="table-row-textarea"
        disabled={disabled}
        id={formField.name}
        name={formField.name}
        placeholder={m.rows_field_type_placeholder({
          field: resolveFieldLabel(field, 'form').toLowerCase(),
        })}
        value={formField.value || ''}
        onBlur={formField.onBlur}
        onChange={(e) => formField.onChange(e.target.value)}
        rows={3}
        aria-invalid={isInvalid}
        aria-required={field.required || undefined}
        aria-describedby={describedBy}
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
