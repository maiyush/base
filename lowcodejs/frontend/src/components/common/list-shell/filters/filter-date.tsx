import React from 'react'

import type { DatepickerValue } from '#/components/common/datepicker'
import { RangeDatepicker } from '#/components/common/datepicker'
import type { FilterField } from '#/components/common/list-shell/list-shell-context'
import { Field, FieldLabel } from '#/components/ui/field'
import { resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'

export function FilterDate({
  field,
  value,
  onChange,
  disabled,
}: {
  readonly field: FilterField
  readonly disabled?: boolean
  readonly value: DatepickerValue | null
  readonly onChange: (value: DatepickerValue | null) => void
}): React.JSX.Element {
  // The desktop panel and the mobile Sheet may mount the same field.
  const controlId = React.useId()
  return (
    <Field data-slot="filter-date">
      <FieldLabel htmlFor={controlId}>
        {resolveFieldLabel(field, 'filter')}
      </FieldLabel>
      <RangeDatepicker
        id={controlId}
        data-testid={`filter-date-${field.slug}`}
        value={value}
        onChange={onChange}
        dualCalendar={false}
        disabled={disabled}
        placeholder={m.kit_filter_fields_select_period()}
      />
    </Field>
  )
}
