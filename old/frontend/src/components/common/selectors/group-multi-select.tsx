import { useQuery } from '@tanstack/react-query'
import * as React from 'react'

import {
  ComboboxPending,
  HiddenChipsCount,
} from '#/components/common/option-combobox'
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
import { groupsAllQueryOptions } from '#/integrations/tanstack-query/queries/user-group'
import { splitVisibleChips } from '#/lib/combobox-search'
import { isSystemGroup, resolveGroupName } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'
import type { AdministratorUserGroupShowResponse } from '@lowcodejs/shared'

type GroupMultiSelectProps = {
  /** Goes to the focusable input: it is the target of the label's `htmlFor`. */
  readonly id?: string
  readonly value?: Array<string>
  readonly onValueChange?: (value: Array<string>) => void
  readonly placeholder?: string
  readonly className?: string
  readonly disabled?: boolean
  /** `aria-required` on the input: the outer label already carries the visual mark. */
  readonly required?: boolean
  /**
   * Group to hide from the list (e.g. the group being edited itself, so it does
   * not include itself).
   */
  readonly excludeId?: string
  /**
   * Hides the four system groups (MASTER, ADMINISTRATOR, MANAGER,
   * REGISTERED). It is the "Grupos englobados" case: the backend refuses to
   * include one of them, so listing them only produced an error on save.
   */
  readonly excludeSystem?: boolean
  /**
   * How many chips to show before summarizing the rest as "+N". null/absent =
   * no limit. Comes from `field.visibleChipsLimit` when the consumer is a
   * USER_GROUP field of a dynamic table; the other callers pass nothing.
   */
  readonly visibleChipsLimit?: number | null
}

/** Uses the friendly name for system groups (Master/Administrador/...). */
export function GroupMultiSelect({
  id,
  value = [],
  onValueChange,
  placeholder = m.kit_group_multi_select_select_groups(),
  className,
  disabled = false,
  required,
  excludeId,
  excludeSystem = false,
  visibleChipsLimit,
}: GroupMultiSelectProps): React.JSX.Element {
  const anchorRef = useComboboxAnchor()
  const { data: groups, status } = useQuery(groupsAllQueryOptions())

  const all = groups ?? []
  const items = all.filter((group) => {
    if (group._id === excludeId) return false
    if (excludeSystem && isSystemGroup(group)) return false
    return true
  })

  const selectedGroups = items.filter((group) => value.includes(group._id))

  return (
    <Combobox
      data-slot="group-multi-select"
      data-testid="group-multi-select"
      items={items}
      multiple
      value={selectedGroups}
      onValueChange={(newGroups: Array<AdministratorUserGroupShowResponse>) => {
        onValueChange?.(newGroups.map((group) => group._id))
      }}
      itemToStringValue={(group: AdministratorUserGroupShowResponse) =>
        group._id
      }
      itemToStringLabel={resolveGroupName}
      disabled={disabled}
    >
      <ComboboxChips
        ref={anchorRef}
        className={className}
      >
        <ComboboxValue>
          {(
            selectedValue: Array<AdministratorUserGroupShowResponse>,
          ): React.ReactNode => {
            let chipsPlaceholder = placeholder
            if (selectedValue.length > 0) {
              chipsPlaceholder = ''
            }
            const { visible, hiddenCount } = splitVisibleChips(
              selectedValue,
              visibleChipsLimit,
            )
            return (
              <React.Fragment>
                {visible.map((group) => (
                  <ComboboxChip
                    key={group._id}
                    aria-label={resolveGroupName(group)}
                  >
                    {resolveGroupName(group)}
                  </ComboboxChip>
                ))}
                <HiddenChipsCount count={hiddenCount} />
                <ComboboxChipsInput
                  id={id}
                  aria-required={required || undefined}
                  placeholder={chipsPlaceholder}
                />
              </React.Fragment>
            )
          }}
        </ComboboxValue>
      </ComboboxChips>
      <ComboboxContent anchor={anchorRef}>
        <ComboboxEmpty>
          {m.kit_group_multi_select_no_group_found_try_another()}
        </ComboboxEmpty>
        {status === 'pending' && <ComboboxPending />}
        {status !== 'pending' && (
          <ComboboxList>
            {(group: AdministratorUserGroupShowResponse): React.ReactNode => (
              <ComboboxItem
                key={group._id}
                value={group}
              >
                {resolveGroupName(group)}
              </ComboboxItem>
            )}
          </ComboboxList>
        )}
      </ComboboxContent>
    </Combobox>
  )
}
