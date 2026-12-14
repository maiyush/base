import { PlusIcon } from '@phosphor-icons/react'
import * as React from 'react'

import { Button } from '#/components/ui/button'
import {
  Field,
  FieldError,
  FieldLabel,
  FieldRequiredMark,
} from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { getNextDropdownOptionColor } from '#/lib/chip-color'
import { uuid } from '#/lib/uuid'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceFieldDropdownResponse } from '@lowcodejs/shared'

import { SortableChips } from './sortable-chips'
import type { SortableChipItem } from './sortable-chips'

type TableFieldDropdownOptionsProps = {
  readonly label: string
  readonly placeholder?: string
  readonly disabled?: boolean
  readonly required?: boolean
}

export function TableFieldDropdownOptions({
  label,
  placeholder = m.kit_table_field_dropdown_options_add_option_2(),
  disabled,
  required,
}: TableFieldDropdownOptionsProps): React.JSX.Element {
  const { field, isInvalid, errors } = useFieldValidation<
    Array<WorkspaceFieldDropdownResponse>
  >('TableFieldDropdownOptions')
  const [inputValue, setInputValue] = React.useState('')
  // A repeated option was silently ignored: Enter did nothing and the
  // person did not know why.
  const [duplicate, setDuplicate] = React.useState<string | null>(null)

  const optionById = new Map(field.value.map((o) => [o.id, o] as const))

  function computeSortableItems(): Array<SortableChipItem> {
    return field.value.map((opt) => ({
      id: opt.id,
      label: String(opt.label),
    }))
  }
  const sortableItems: Array<SortableChipItem> = computeSortableItems()

  const handleAddOption = (): void => {
    const trimmed = inputValue.trim()
    if (!trimmed) return

    const exists = field.value.some(
      (opt) => opt.label.toLowerCase() === trimmed.toLowerCase(),
    )
    if (exists) {
      setDuplicate(trimmed)
      return
    }
    setDuplicate(null)

    const newOption: WorkspaceFieldDropdownResponse = {
      id: uuid(),
      label: trimmed,
      color: getNextDropdownOptionColor(field.value.length),
    }

    field.onChange([...field.value, newOption])
    field.onBlur()
    setInputValue('')
  }

  const handleRemoveOption = (optionId: string): void => {
    field.onChange(field.value.filter((opt) => opt.id !== optionId))
    field.onBlur()
  }

  const handleReorder = (newItems: Array<SortableChipItem>): void => {
    const reorderedOptions: Array<WorkspaceFieldDropdownResponse> =
      newItems.map((item) => {
        const prev = optionById.get(item.id)
        return {
          id: item.id,
          label: String(item.label),
          color: prev?.color ?? null,
        }
      })
    field.onChange(reorderedOptions)
  }

  const patchOption = (
    id: string,
    patch: Partial<WorkspaceFieldDropdownResponse>,
  ): void => {
    field.onChange(
      field.value.map((opt) => {
        if (opt.id === id) return { ...opt, ...patch }
        return opt
      }),
    )
  }

  const handleLabelChange = (id: string, newLabel: string): void => {
    const clash = field.value.some(
      (opt) =>
        opt.id !== id &&
        opt.label.trim().toLowerCase() === newLabel.trim().toLowerCase(),
    )
    if (clash) {
      setDuplicate(newLabel.trim())
      return
    }
    setDuplicate(null)
    patchOption(id, { label: newLabel })
    field.onBlur()
  }

  const handleKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleAddOption()
    }
  }

  let onRemoveHandler: ((id: string) => void) | undefined = undefined
  if (!disabled) {
    onRemoveHandler = handleRemoveOption
  }

  let onLabelChangeHandler: ((id: string, label: string) => void) | undefined =
    undefined
  if (!disabled) {
    onLabelChangeHandler = handleLabelChange
  }

  return (
    <Field
      data-slot="table-field-dropdown-options"
      data-testid="table-field-dropdown-options"
      data-invalid={isInvalid}
    >
      <FieldLabel htmlFor={field.name}>
        {label}
        {required && <FieldRequiredMark />}
      </FieldLabel>

      <SortableChips
        items={sortableItems}
        onReorder={handleReorder}
        onRemove={onRemoveHandler}
        disabled={disabled}
        getItemColor={(id) => optionById.get(id)?.color ?? undefined}
        onItemColorChange={(id, color) =>
          patchOption(id, { color: color ?? null })
        }
        onItemLabelChange={onLabelChangeHandler}
      >
        <div className="flex flex-1 items-center gap-1">
          <Input
            id={field.name}
            value={inputValue}
            onChange={(e) => {
              setInputValue(e.target.value)
              setDuplicate(null)
            }}
            onBlur={() => field.onBlur()}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            disabled={disabled}
            className="h-6 min-w-24 flex-1 border-none p-0 shadow-none focus-visible:ring-0"
          />
          <Button
            aria-label={m.kit_table_field_dropdown_options_add_option()}
            type="button"
            variant="ghost"
            size="icon-sm"
            data-testid="table-field-dropdown-options-add-btn"
            onClick={handleAddOption}
            disabled={disabled || !inputValue.trim()}
          >
            <PlusIcon />
          </Button>
        </div>
      </SortableChips>

      {duplicate && (
        <p
          role="status"
          className="text-sm text-warning-text"
        >
          {m.kit_table_field_dropdown_options_option_already_exists_field({
            duplicate,
          })}
        </p>
      )}

      {isInvalid && <FieldError errors={errors} />}
    </Field>
  )
}
