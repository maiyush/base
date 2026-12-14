import { useQuery } from '@tanstack/react-query'
import * as React from 'react'

import { ComboboxPending } from '#/components/common/option-combobox'
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '#/components/ui/combobox'
import { groupsAllQueryOptions } from '#/integrations/tanstack-query/queries/user-group'
import { PERMISSION_TARGET } from '#/lib/entity'
import { resolveGroupName } from '#/lib/labels'
import { groupBinding, nobodyBinding, publicBinding } from '#/lib/permission'
import { m } from '#/paraglide/messages.js'
import type { PermissionBinding } from '@lowcodejs/shared'

/** Synthetic ids for the fixed options (which are not groups). */
const PUBLIC_ID = '__PUBLIC__'
const NOBODY_ID = '__NOBODY__'

type Option = {
  readonly id: string
  readonly label: string
  readonly description?: string
}

/**
 * What the binding decides about: an action (field, table) or seeing a menu. The
 * menu said "pode realizar esta acao", which is not what visibility does.
 */
export type PermissionBindingSubject = 'action' | 'menu'

type BindingDescriptions = {
  readonly public: () => string
  readonly nobody: () => string
  readonly group: () => string
}

/**
 * Descriptions of the fixed options; they explain the effect of each binding (QA
 * request: "explain what each option does"). GROUP is described per group option below.
 */
const DESCRIPTIONS_BY_SUBJECT: Record<
  PermissionBindingSubject,
  BindingDescriptions
> = {
  action: {
    public: m.kit_permission_binding_action_public,
    nobody: m.kit_permission_binding_action_nobody,
    group: m.kit_permission_binding_action_group,
  },
  menu: {
    public: m.kit_permission_binding_menu_public,
    nobody: m.kit_permission_binding_menu_nobody,
    group: m.kit_permission_binding_menu_group,
  },
}

type PermissionBindingSelectProps = {
  /** Goes to the focusable input: it is the target of the label's `htmlFor`. */
  readonly id?: string
  readonly value?: PermissionBinding
  readonly onValueChange?: (value: PermissionBinding) => void
  readonly placeholder?: string
  readonly className?: string
  readonly disabled?: boolean
  readonly subject?: PermissionBindingSubject
}

/** The persisted binding becomes the id of the selected option. */
function bindingToId(binding: PermissionBinding | undefined): string {
  if (!binding) return NOBODY_ID
  if (binding.kind === PERMISSION_TARGET.PUBLIC) return PUBLIC_ID
  if (binding.kind === PERMISSION_TARGET.GROUP) return binding.group ?? ''
  return NOBODY_ID
}

/** The selected option becomes a binding again. */
function idToBinding(id: string): PermissionBinding {
  if (id === PUBLIC_ID) return publicBinding()
  if (id === NOBODY_ID) return nobodyBinding()
  return groupBinding(id)
}

export function PermissionBindingSelect({
  id,
  value,
  onValueChange,
  placeholder = m.kit_permission_binding_select_select(),
  className,
  disabled = false,
  subject = 'action',
}: PermissionBindingSelectProps): React.JSX.Element {
  const { data: groups, status } = useQuery(groupsAllQueryOptions())
  const descriptions = DESCRIPTIONS_BY_SUBJECT[subject]

  const fixed: Array<Option> = [
    {
      id: PUBLIC_ID,
      label: m.kit_permission_binding_everyone(),
      description: descriptions.public(),
    },
    {
      id: NOBODY_ID,
      label: m.kit_permission_binding_nobody(),
      description: descriptions.nobody(),
    },
  ]
  const groupOptions = (groups ?? []).map((group) => ({
    id: group._id,
    label: resolveGroupName(group),
    description: descriptions.group(),
  }))
  const items = [...fixed, ...groupOptions]

  const selectedId = bindingToId(value)

  const selected = items.find((item) => item.id === selectedId) ?? null

  return (
    <Combobox
      data-slot="permission-binding-select"
      data-testid="permission-binding-select"
      items={items}
      value={selected}
      onValueChange={(option: Option | null) => {
        if (!option) return
        onValueChange?.(idToBinding(option.id))
      }}
      itemToStringValue={(option: Option) => option.id}
      itemToStringLabel={(option: Option) => option.label}
      disabled={disabled}
    >
      <ComboboxInput
        id={id}
        placeholder={selected?.label || placeholder}
        className={className}
      />
      <ComboboxContent>
        <ComboboxEmpty>
          {m.kit_permission_binding_select_no_option_found_try_another()}
        </ComboboxEmpty>
        {status === 'pending' && <ComboboxPending />}
        {status !== 'pending' && (
          <ComboboxList>
            {(option: Option): React.ReactNode => (
              <ComboboxItem
                key={option.id}
                value={option}
              >
                <div className="flex flex-1 flex-col">
                  <span className="font-medium">{option.label}</span>
                  {option.description && (
                    <span className="text-muted-foreground text-sm">
                      {option.description}
                    </span>
                  )}
                </div>
              </ComboboxItem>
            )}
          </ComboboxList>
        )}
      </ComboboxContent>
    </Combobox>
  )
}
