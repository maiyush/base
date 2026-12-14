import type { Icon } from '@phosphor-icons/react'
import React from 'react'

import {
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuSeparator,
} from '#/components/ui/context-menu'
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '#/components/ui/dropdown-menu'

/**
 * An action of the folder or item menu. The same list draws the "..." and the
 * right click: writing the items twice left one menu without what the other
 * one got.
 */
export type FilesMenuAction = {
  readonly key: string
  readonly label: string
  readonly icon: Icon
  readonly onClick: () => void
  readonly disabled?: boolean
  readonly destructive?: boolean
  /** A separator before this item. */
  readonly separated?: boolean
}

type FilesMenuActionsProps = {
  readonly actions: ReadonlyArray<FilesMenuAction>
}

function variantOf(action: FilesMenuAction): 'default' | 'destructive' {
  if (action.destructive) return 'destructive'
  return 'default'
}

export function FilesDropdownActions({
  actions,
}: FilesMenuActionsProps): React.JSX.Element {
  return (
    <DropdownMenuGroup>
      {actions.map((action) => (
        <React.Fragment key={action.key}>
          {action.separated && <DropdownMenuSeparator />}
          <DropdownMenuItem
            className="cursor-pointer"
            variant={variantOf(action)}
            disabled={action.disabled}
            onClick={action.onClick}
            data-testid={`files-action-${action.key}`}
          >
            <action.icon />
            <span>{action.label}</span>
          </DropdownMenuItem>
        </React.Fragment>
      ))}
    </DropdownMenuGroup>
  )
}

export function FilesContextActions({
  actions,
}: FilesMenuActionsProps): React.JSX.Element {
  return (
    <ContextMenuGroup>
      {actions.map((action) => (
        <React.Fragment key={action.key}>
          {action.separated && <ContextMenuSeparator />}
          <ContextMenuItem
            className="cursor-pointer"
            variant={variantOf(action)}
            disabled={action.disabled}
            onClick={action.onClick}
          >
            <action.icon />
            <span>{action.label}</span>
          </ContextMenuItem>
        </React.Fragment>
      ))}
    </ContextMenuGroup>
  )
}
