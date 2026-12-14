import { TreeStructureIcon } from '@phosphor-icons/react'
import * as React from 'react'

import {
  Field,
  FieldError,
  FieldLabel,
  FieldRequiredMark,
} from '#/components/ui/field'
import type { SelectItemData } from '#/components/ui/select'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { useSessionQuery } from '#/hooks/use-session'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { menusAllQueryOptions } from '#/integrations/tanstack-query/queries/menu'
import { sortByPosition } from '#/lib/menu/menu'
import { getDescendantIds, menuParentId } from '#/lib/menu/menu-ref'
import { m } from '#/paraglide/messages.js'
import type { AdministratorMenuShowResponse } from '@lowcodejs/shared'

type FieldMenuPositionSelectProps = {
  readonly label: string
  readonly parentId?: string
  readonly disabled?: boolean
  readonly excludeId?: string
  readonly required?: boolean
}

export function FieldMenuPositionSelect({
  label,
  parentId,
  disabled,
  excludeId,
  required,
}: FieldMenuPositionSelectProps): React.JSX.Element {
  const { field, isInvalid, errors } = useFieldValidation<string>(
    'FieldMenuPositionSelect',
  )
  const { data: menus, status } = useSessionQuery(menusAllQueryOptions())
  const errorId = `${field.name}-error`

  function computeSiblings(): Array<AdministratorMenuShowResponse> {
    if (!menus) return []

    const excludedIds = new Set<string>()
    if (excludeId) {
      excludedIds.add(excludeId)
      for (const descendantId of getDescendantIds(menus, excludeId)) {
        excludedIds.add(descendantId)
      }
    }

    return sortByPosition(
      menus.filter((menu) => {
        if (excludedIds.has(menu._id)) return false
        return menuParentId(menu) === (parentId || null)
      }),
    )
  }
  const siblings = computeSiblings()

  let firstValue = '0'
  if (parentId) firstValue = '1'
  const options = [{ value: firstValue, label: m.menus_position_first_item() }]

  siblings.forEach((menu, index) => {
    let value = String(index + 1)
    if (parentId) value = String(index + 2)
    options.push({
      value,
      label: m.menus_position_after({ name: menu.name }),
    })
  })

  // The effect depends only on what decides: whether the current value is an option, and which is
  // the last one. The options list is new on every render.
  const currentIsOption = options.some((option) => option.value === field.value)
  let positionFallback = '0'
  if (parentId) positionFallback = '1'
  const lastOptionValue = options[options.length - 1]?.value ?? positionFallback

  React.useEffect(() => {
    // Only with the menus loaded. Before that the options only have "Primeiro
    // item": the saved position (e.g. "3") was not among them, the effect
    // swapped it for the last option, and when the list arrived the original had already
    // been lost -- opening the edit and saving moved the menu.
    if (status !== 'success') return
    if (field.value && currentIsOption) return
    field.onChange(lastOptionValue)
  }, [field, currentIsOption, lastOptionValue, status])

  return (
    <Field
      data-slot="field-menu-position-select"
      data-testid="field-menu-position-select"
      data-invalid={isInvalid}
    >
      <FieldLabel htmlFor={field.name}>
        {label}
        {required && <FieldRequiredMark />}
      </FieldLabel>
      <Select
        items={options}
        data-testid="field-menu-position-select"
        disabled={disabled || status === 'pending'}
        value={field.value}
        aria-label={label}
        onValueChange={(value) => field.onChange(value)}
      >
        <SelectTrigger
          aria-required={required || undefined}
          id={field.name}
        >
          <SelectValue
            placeholder={m.menus_field_menu_position_select_select_position()}
          />
        </SelectTrigger>
        <SelectContent>
          {(option: SelectItemData): React.ReactNode => (
            <SelectItem
              key={option.value}
              value={option.value}
            >
              <span className="inline-flex items-center gap-2">
                <TreeStructureIcon className="text-muted-foreground" />
                {option.label}
              </span>
            </SelectItem>
          )}
        </SelectContent>
      </Select>
      {isInvalid && (
        <FieldError
          id={errorId}
          errors={errors}
        />
      )}
    </Field>
  )
}
