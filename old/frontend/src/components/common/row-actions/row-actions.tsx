import { DotsThreeIcon } from '@phosphor-icons/react'
import React from 'react'

import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { m } from '#/paraglide/messages.js'

type RowActionsProps = {
  /** The accessible name of the open menu: "Ações do grupo". */
  readonly label: string
  /** Round trigger (tables and users). */
  readonly rounded?: boolean
  /** The trigger's accessible name; "Ações" when the row asks for nothing else. */
  readonly triggerLabel?: string
  /** The trigger `data-testid`, when e2e locates it by row. */
  readonly triggerTestId?: string
  readonly contentClassName?: string
  /** The items, below the "Ações" title. */
  readonly children: React.ReactNode
  /**
   * The dialogs the items open. They stay inside the shell: a click on them
   * bubbles through the React tree up to the row, and the shell is what stops it.
   */
  readonly dialogs?: React.ReactNode
}

/**
 * The row "..." of the lists: the trigger, the "Ações" title and the items.
 * The click does not reach the row (which navigates to the detail). It was the
 * same shell written in each actions cell (groups, users, menus, tables, logs).
 */
export function RowActions({
  label,
  rounded = false,
  triggerLabel = m.common_actions(),
  triggerTestId,
  contentClassName = 'mr-10',
  children,
  dialogs,
}: RowActionsProps): React.JSX.Element {
  let triggerClassName: string | undefined
  if (rounded) triggerClassName = 'rounded-full'

  return (
    <div
      role="presentation"
      onClick={(e) => e.stopPropagation()}
    >
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              className={triggerClassName}
              aria-label={triggerLabel}
              data-testid={triggerTestId}
            />
          }
        >
          <DotsThreeIcon />
        </DropdownMenuTrigger>

        <DropdownMenuContent
          aria-label={label}
          className={contentClassName}
        >
          <DropdownMenuGroup>
            <DropdownMenuLabel>{m.common_actions()}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {children}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {dialogs}
    </div>
  )
}
