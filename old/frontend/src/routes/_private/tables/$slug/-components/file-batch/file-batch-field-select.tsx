import React from 'react'

import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import type { SelectItemData } from '#/components/ui/select'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'

/**
 * A table field `Select`, bound to the form.
 *
 * **It is not `TableLayoutFieldSelect`** from `dynamic-table/table-config/`, and the
 * difference is the sentinel: that one always offers an `__auto__` option
 * ("Automático"), because configuring the layout is optional. Here both fields are
 * required — without an attachment field there is nothing to save.
 *
 * Bound through `useFieldValidation`, not `setValue`: it is what registers the
 * field, marks `dirty` and lets `applyHTTPErrorToForm` find where to paint the 422.
 */
export function FileBatchFieldSelect({
  label,
  placeholder,
  options,
  disabled,
}: {
  readonly label: string
  readonly placeholder: string
  readonly options: ReadonlyArray<SelectItemData>
  readonly disabled: boolean
}): React.JSX.Element {
  const { field, isInvalid, errors } = useFieldValidation<string>(
    'FileBatchFieldSelect',
  )

  return (
    <Field data-invalid={isInvalid}>
      <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
      {/* `items` on the Root is required: without it `SelectValue` prints the raw
          id on the trigger, instead of the field name. */}
      <Select
        items={options}
        value={field.value ?? ''}
        onValueChange={(value: string) => field.onChange(value)}
        disabled={disabled}
      >
        <SelectTrigger id={field.name}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent />
      </Select>
      {isInvalid && <FieldError errors={errors} />}
    </Field>
  )
}
