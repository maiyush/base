import * as React from 'react'

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '#/components/ui/combobox'

import { ComboboxPending } from './combobox-load-more'

/** One choice of the combobox: what is stored and what the user reads. */
export type ComboboxOption = {
  readonly value: string
  readonly label: string
  /** Second line under the label (slug, path). */
  readonly description?: string
  /** Nesting level, for a tree shown as a flat list. */
  readonly depth?: number
}

type OptionComboboxProps<TOption extends ComboboxOption> = {
  /** Goes to the focusable input: it is the target of the label's `htmlFor`. */
  readonly id?: string
  /** Names `data-slot` and `data-testid` of the root. */
  readonly slot: string
  readonly options: ReadonlyArray<TOption>
  readonly status: 'pending' | 'error' | 'success'
  readonly value?: string
  readonly onValueChange?: (option: TOption | null) => void
  readonly placeholder: string
  readonly emptyText: string
  readonly className?: string
  readonly disabled?: boolean
  /** `aria-required` on the input: the outer label already carries the visual mark. */
  readonly required?: boolean
}

/**
 * Stable empty value: a new `[]` per render would invalidate the selection
 * `useMemo` of whoever builds the options.
 */
const NO_OPTIONS: ReadonlyArray<never> = []

/**
 * Single-value combobox over a list already in memory: the selected option
 * shows as the placeholder, the list waits for the query, and an empty search
 * says so.
 */
export function OptionCombobox<TOption extends ComboboxOption>({
  id,
  slot,
  options,
  status,
  value = '',
  onValueChange,
  placeholder,
  emptyText,
  className,
  disabled = false,
  required,
}: OptionComboboxProps<TOption>): React.JSX.Element {
  const selected = options.find((option) => option.value === value) ?? null

  // Base UI `Combobox.Root` renders no element: `data-slot` and `data-testid`
  // on it vanished from the DOM. The `div` with `display: contents` is the root
  // that exists, without entering the layout of whoever wraps the field.
  return (
    <div
      data-slot={slot}
      data-testid={slot}
      className="contents"
    >
      <Combobox
        items={options}
        value={selected}
        onValueChange={(option: TOption | null) => {
          onValueChange?.(option)
        }}
        itemToStringValue={(option: TOption) => option.value}
        itemToStringLabel={(option: TOption) => option.label}
        disabled={disabled}
      >
        <ComboboxInput
          id={id}
          aria-required={required || undefined}
          placeholder={selected?.label || placeholder}
          showClear={selected !== null}
          className={className}
        />
        <ComboboxContent>
          <ComboboxEmpty>{emptyText}</ComboboxEmpty>
          {status === 'pending' && <ComboboxPending />}
          {status === 'success' && (
            <ComboboxList>
              {(option: TOption): React.ReactNode => (
                <ComboboxItem
                  key={option.value}
                  value={option}
                >
                  <OptionLabel option={option} />
                </ComboboxItem>
              )}
            </ComboboxList>
          )}
        </ComboboxContent>
      </Combobox>
    </div>
  )
}

function OptionLabel({
  option,
}: {
  readonly option: ComboboxOption
}): React.ReactNode {
  if (option.description === undefined) return option.label
  return (
    <div
      className="flex flex-col"
      style={{ paddingLeft: `${(option.depth ?? 0) * 16}px` }}
    >
      <span className="font-medium">{option.label}</span>
      <span className="text-muted-foreground text-xs">
        {option.description}
      </span>
    </div>
  )
}

/**
 * Turns the records of a query into options; no data yet is the one stable
 * empty list. Callers keep the result in a `useMemo` over the records.
 */
export function toOptions<TItem, TOption extends ComboboxOption>(
  items: ReadonlyArray<TItem> | undefined,
  toOption: (item: TItem) => TOption,
): ReadonlyArray<TOption> {
  if (!items) return NO_OPTIONS
  return items.map(toOption)
}
