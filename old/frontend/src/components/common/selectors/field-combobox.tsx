import { useQuery } from '@tanstack/react-query'
import * as React from 'react'

import { OptionCombobox, toOptions } from '#/components/common/option-combobox'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'

type FieldComboboxProps = {
  /** Goes to the focusable input: it is the target of the label's `htmlFor`. */
  readonly id?: string
  readonly value?: string
  readonly onValueChange?: (value: string, slug?: string) => void
  readonly placeholder?: string
  readonly className?: string
  readonly disabled?: boolean
  /** `aria-required` on the input: the outer label already carries the visual mark. */
  readonly required?: boolean
  readonly tableSlug: string
}

export function FieldCombobox({
  id,
  value = '',
  onValueChange,
  placeholder = m.kit_field_combobox_select_field(),
  className,
  disabled = false,
  required,
  tableSlug,
}: FieldComboboxProps): React.JSX.Element {
  const { data, status } = useQuery(tableQueryOptions(tableSlug))

  const options = toOptions(data?.fields, (field) => ({
    value: field._id,
    label: resolveFieldLabel(field),
    description: field.slug,
    slug: field.slug,
  }))

  return (
    <OptionCombobox
      slot="field-combobox"
      id={id}
      options={options}
      status={status}
      value={value}
      onValueChange={(option) => {
        onValueChange?.(option?.value ?? '', option?.slug)
      }}
      placeholder={placeholder}
      emptyText={m.kit_field_combobox_no_field_found_try_another()}
      className={className}
      disabled={disabled}
      required={required}
    />
  )
}
