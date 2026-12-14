import * as React from 'react'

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
import { m } from '#/paraglide/messages.js'

type ValidationOption = {
  readonly value: string
  readonly label: string
  readonly async?: boolean
}

type ValidationMultiSelectProps = {
  /** Goes to the focusable input: it is the target of the label `htmlFor`. */
  readonly id?: string
  readonly options: ReadonlyArray<ValidationOption>
  readonly value?: Array<string>
  readonly onValueChange?: (value: Array<string>) => void
  readonly placeholder?: string
  readonly disabled?: boolean
}

export function ValidationMultiSelect({
  id,
  options,
  value = [],
  onValueChange,
  placeholder = m.kit_validation_multi_select_select_validations(),
  disabled = false,
}: ValidationMultiSelectProps): React.JSX.Element {
  const anchorRef = useComboboxAnchor()

  const selectedOptions = options.filter((opt) => value.includes(opt.value))

  return (
    <Combobox
      items={options}
      multiple
      value={selectedOptions}
      onValueChange={(newOptions: Array<ValidationOption>) => {
        onValueChange?.(newOptions.map((o) => o.value))
      }}
      itemToStringLabel={(opt: ValidationOption) => opt.label}
      disabled={disabled}
    >
      <ComboboxChips
        ref={anchorRef}
        data-testid="validation-multi-select"
      >
        <ComboboxValue>
          {(selectedValue: Array<ValidationOption>): React.ReactNode => {
            let chipsPlaceholder = placeholder
            if (selectedValue.length > 0) chipsPlaceholder = ''
            return (
              <React.Fragment>
                {selectedValue.map((opt) => (
                  <ComboboxChip
                    key={opt.value}
                    aria-label={opt.label}
                  >
                    {opt.label}
                  </ComboboxChip>
                ))}
                <ComboboxChipsInput
                  id={id}
                  placeholder={chipsPlaceholder}
                />
              </React.Fragment>
            )
          }}
        </ComboboxValue>
      </ComboboxChips>
      <ComboboxContent anchor={anchorRef}>
        <ComboboxEmpty>
          {m.kit_validation_multi_select_no_validation_found_try_another()}
        </ComboboxEmpty>
        <ComboboxList>
          {(opt: ValidationOption): React.ReactNode => (
            <ComboboxItem
              key={opt.value}
              value={opt}
            >
              <div className="flex flex-1 items-center justify-between gap-2">
                <span>{opt.label}</span>
                {opt.async && (
                  <span className="text-muted-foreground text-xs">
                    {m.kit_validation_multi_select_server()}
                  </span>
                )}
              </div>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
