import { useQuery } from '@tanstack/react-query'
import * as React from 'react'

import { OptionCombobox, toOptions } from '#/components/common/option-combobox'
import { groupsAllQueryOptions } from '#/integrations/tanstack-query/queries/user-group'
import { resolveGroupName } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'

type GroupComboboxProps = {
  /** Goes to the focusable input: it is the target of the label's `htmlFor`. */
  readonly id?: string
  readonly value?: string
  readonly onValueChange?: (value: string) => void
  readonly placeholder?: string
  readonly className?: string
  readonly disabled?: boolean
  /** `aria-required` on the input: the outer label already carries the visual mark. */
  readonly required?: boolean
}

/** Uses the friendly name for system groups (Master/Administrador/...). */
export function GroupCombobox({
  id,
  value = '',
  onValueChange,
  placeholder = m.kit_group_combobox_select_group(),
  className,
  disabled = false,
  required,
}: GroupComboboxProps): React.JSX.Element {
  const { data: groups, status } = useQuery(groupsAllQueryOptions())

  // Memo over `groups` (stable cache reference): the loose `map` produced
  // a new list per render and invalidated the selection.
  const options = toOptions(groups, (group) => ({
    value: group._id,
    label: resolveGroupName(group),
  }))

  return (
    <OptionCombobox
      slot="group-combobox"
      id={id}
      options={options}
      status={status}
      value={value}
      onValueChange={(option) => {
        onValueChange?.(option?.value ?? '')
      }}
      placeholder={placeholder}
      emptyText={m.kit_group_combobox_no_group_found_try_another()}
      className={className}
      disabled={disabled}
      required={required}
    />
  )
}
