import { DotsThreeIcon, EyeIcon, PencilIcon } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import React from 'react'

import { ExtensionSlot } from '#/components/common/extension-slot'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { useTablePermission } from '#/hooks/use-table-permission'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

type TableRowActionsMenuProps = {
  readonly slug: string
  readonly row: WorkspaceRowShowResponse
  readonly table?: WorkspaceTableShowResponse
  readonly ref?: React.Ref<HTMLDivElement>
  readonly align?: 'start' | 'end'
  readonly contentClassName?: string
  /** Extra menu items, between "Editar" and the extension ones. */
  readonly items?: React.ReactNode
  /**
   * The dialogs the items open. They stay inside the `div` that stops the click:
   * the portal event bubbles up the React tree and would open the record.
   */
  readonly children?: React.ReactNode
}

/** The record "..." menu: Visualizar, Editar and the extensions slot. */
export function TableRowActionsMenu({
  slug,
  row,
  table,
  ref,
  align = 'end',
  contentClassName,
  items,
  children,
}: TableRowActionsMenuProps): React.JSX.Element {
  const permission = useTablePermission(table)
  const canEdit = permission.can('UPDATE_ROW') && row.trashedAt == null

  return (
    <div
      ref={ref}
      role="presentation"
      onClick={(e) => e.stopPropagation()}
    >
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger
          aria-label={m.common_actions()}
          data-row-actions=""
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              className="rounded-full cursor-pointer"
            />
          }
        >
          <DotsThreeIcon />
        </DropdownMenuTrigger>

        <DropdownMenuContent
          align={align}
          className={contentClassName}
          aria-label={m.views_table_row_actions_menu_record_actions()}
        >
          <DropdownMenuGroup>
            <DropdownMenuLabel>{m.common_actions()}</DropdownMenuLabel>
            <DropdownMenuSeparator />

            <DropdownMenuItem
              className="cursor-pointer"
              render={
                <Link
                  to="/tables/$slug/row/$rowId"
                  params={{ slug, rowId: row._id }}
                />
              }
            >
              <EyeIcon />
              <span>{m.common_view()}</span>
            </DropdownMenuItem>

            {canEdit && (
              <DropdownMenuItem
                className="cursor-pointer"
                render={
                  <Link
                    to="/tables/$slug/row/$rowId/edit"
                    params={{ slug, rowId: row._id }}
                  />
                }
              >
                <PencilIcon />
                <span>{m.common_edit()}</span>
              </DropdownMenuItem>
            )}

            {items}

            <ExtensionSlot
              id="table.row.actions"
              context={{ table, row, slug }}
            />
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {children}
    </div>
  )
}
