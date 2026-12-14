import React from 'react'

import {
  GroupMultiSelect,
  UserMultiSelect,
} from '#/components/common/selectors'
import { Field, FieldLabel } from '#/components/ui/field'
import { resolveFieldLabel } from '#/lib/table'

import { filterPlaceholder } from './filter-values'
import type { FilterListProps } from './filter-values'

type MultiSelectControl = React.ComponentType<{
  readonly id: string
  readonly value: Array<string>
  readonly onValueChange: (value: Array<string>) => void
  readonly placeholder: string
}>

/** User and group: the same filter, only the domain multi-select changes. */
function multiSelectFilter(
  slot: string,
  MultiSelect: MultiSelectControl,
): (props: FilterListProps) => React.JSX.Element {
  return function MultiSelectFilter({
    field,
    value,
    onChange,
  }: FilterListProps): React.JSX.Element {
    // The desktop panel and the mobile Sheet may mount the same field.
    const controlId = React.useId()
    return (
      <Field data-slot={slot}>
        <FieldLabel htmlFor={controlId}>
          {resolveFieldLabel(field, 'filter')}
        </FieldLabel>
        <MultiSelect
          id={controlId}
          value={value}
          onValueChange={onChange}
          placeholder={filterPlaceholder(field)}
        />
      </Field>
    )
  }
}

export const FilterUser = multiSelectFilter('filter-user', UserMultiSelect)

export const FilterUserGroup = multiSelectFilter(
  'filter-user-group',
  GroupMultiSelect,
)
