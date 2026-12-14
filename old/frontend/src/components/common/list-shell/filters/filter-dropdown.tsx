import React from 'react'

import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from '#/components/ui/combobox'
import { Field, FieldLabel } from '#/components/ui/field'
import type { SelectItemData } from '#/components/ui/select'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { getDropdownContrastStyle, toneVars } from '#/lib/chip-color'
import { resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'

import { filterPlaceholder } from './filter-values'
import type { FilterListProps } from './filter-values'

type DropdownOption = {
  readonly value: string
  readonly label: string
  readonly color?: string | null
}

export function FilterDropdown({
  field,
  value,
  onChange,
}: FilterListProps): React.JSX.Element {
  const anchorRef = useComboboxAnchor()
  // The desktop panel and the mobile Sheet may mount the same field.
  const controlId = React.useId()
  const options: Array<DropdownOption> = (field.dropdown ?? []).map((d) => ({
    value: d.id,
    label: d.label,
    color: d.color,
  }))

  const selectedOptions = options.filter((opt) => value.includes(opt.value))

  // The color comes from the item itself: it is the Select `items` that makes the trigger show
  // the label instead of the option id.
  function computeSelectItems(): Array<SelectItemData> {
    return options.map((option) => ({
      value: option.value,
      label: option.label,
      className: 'mb-1 last:mb-0',
      style: getDropdownContrastStyle(option.color),
    }))
  }
  const selectItems: Array<SelectItemData> = computeSelectItems()

  let singleValue = ''
  const [firstValue] = value
  if (firstValue !== undefined) {
    singleValue = firstValue
  }

  if (field.multiple) {
    return (
      <Field>
        <FieldLabel htmlFor={controlId}>
          {resolveFieldLabel(field, 'filter')}
        </FieldLabel>
        <Combobox
          items={options}
          multiple
          value={selectedOptions}
          onValueChange={(newValue: Array<DropdownOption>) => {
            onChange(newValue.map((v) => v.value))
          }}
          itemToStringLabel={(opt: DropdownOption) => opt.label}
        >
          <ComboboxChips
            ref={anchorRef}
            className="w-full"
          >
            <ComboboxValue>
              {(values: Array<DropdownOption>): React.ReactNode => {
                let chipsPlaceholder = filterPlaceholder(field)
                if (values.length > 0) {
                  chipsPlaceholder = ''
                }
                return (
                  <React.Fragment>
                    {values.map((opt) => (
                      <ComboboxChip
                        key={opt.value}
                        aria-label={opt.label}
                        style={getDropdownContrastStyle(opt.color)}
                      >
                        {opt.label}
                      </ComboboxChip>
                    ))}
                    <ComboboxChipsInput
                      id={controlId}
                      placeholder={chipsPlaceholder}
                    />
                  </React.Fragment>
                )
              }}
            </ComboboxValue>
          </ComboboxChips>
          <ComboboxContent anchor={anchorRef}>
            <ComboboxEmpty>
              {m.kit_filter_fields_no_results_found_try_another()}
            </ComboboxEmpty>
            <ComboboxList>
              {(opt: DropdownOption): React.ReactNode => (
                <ComboboxItem
                  key={opt.value}
                  value={opt}
                  className="mb-1 last:mb-0"
                  style={toneVars(opt.color, { background: 28 })}
                >
                  {opt.label}
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
      </Field>
    )
  }

  return (
    <Field>
      <FieldLabel htmlFor={controlId}>
        {resolveFieldLabel(field, 'filter')}
      </FieldLabel>
      <Select
        items={selectItems}
        value={singleValue}
        onValueChange={(v) => {
          if (v) {
            onChange([v])
          } else {
            onChange([])
          }
        }}
      >
        <SelectTrigger
          id={controlId}
          data-testid={`filter-select-${field.slug}`}
          className="w-full"
        >
          <SelectValue placeholder={filterPlaceholder(field)} />
        </SelectTrigger>
        <SelectContent />
      </Select>
    </Field>
  )
}
