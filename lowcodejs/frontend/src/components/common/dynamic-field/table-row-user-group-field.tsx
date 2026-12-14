import React from 'react'

import { GroupCombobox, GroupMultiSelect } from '#/components/common/selectors'
import { Field, FieldError } from '#/components/ui/field'
import { KitFieldValue } from '#/integrations/react-hook-form/field-value'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceFieldShowResponse as FieldRecord } from '@lowcodejs/shared'

import { TableRowFieldLabel } from './table-row-field-label'

type TableRowUserGroupFieldProps = {
  readonly field: FieldRecord
  readonly disabled?: boolean
}

// Field value = Array<string> of group ids (same as DROPDOWN/CATEGORY).
// Reuses the ready group selectors (GroupMultiSelect/GroupCombobox) instead
// of reimplementing search/scroll.
export function TableRowUserGroupField({
  field,
  disabled,
}: TableRowUserGroupFieldProps): React.JSX.Element {
  const {
    field: formField,
    isInvalid,
    errors,
    errorId,
  } = useFieldValidation<Array<string>>('TableRowUserGroupField')

  const selectedIds = KitFieldValue.ids(formField.value)

  const placeholder = m.rows_field_select_placeholder({
    field: resolveFieldLabel(field, 'form').toLowerCase(),
  })

  return (
    <Field
      data-slot="table-row-user-group-field"
      data-testid="table-row-user-group"
      data-invalid={isInvalid}
    >
      <TableRowFieldLabel
        field={field}
        htmlFor={formField.name}
      />
      {field.multiple && (
        <GroupMultiSelect
          id={formField.name}
          required={field.required}
          value={selectedIds}
          onValueChange={(ids) => formField.onChange(ids)}
          placeholder={placeholder}
          disabled={disabled}
          visibleChipsLimit={field.visibleChipsLimit}
        />
      )}
      {!field.multiple && (
        <GroupCombobox
          id={formField.name}
          required={field.required}
          value={selectedIds[0] ?? ''}
          onValueChange={(id) => {
            const nextIds: Array<string> = []
            if (id) nextIds.push(id)
            formField.onChange(nextIds)
          }}
          placeholder={placeholder}
          disabled={disabled}
        />
      )}
      {isInvalid && (
        <FieldError
          id={errorId}
          errors={errors}
        />
      )}
    </Field>
  )
}
