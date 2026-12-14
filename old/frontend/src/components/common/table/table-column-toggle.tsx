import { SlidersHorizontalIcon } from '@phosphor-icons/react'
import type { Table as TanstackTable } from '@tanstack/react-table'

import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import type { DataTableFeatures } from '#/lib/data-table-features'
import { m } from '#/paraglide/messages.js'

type DataTableColumnToggleProps<TData extends object> = {
  readonly table: TanstackTable<DataTableFeatures, TData>
}

export function DataTableColumnToggle<TData extends object>({
  table,
}: DataTableColumnToggleProps<TData>): React.JSX.Element {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            data-slot="data-table-column-toggle"
            data-testid="column-toggle-btn"
            variant="outline"
            size="sm"
          />
        }
      >
        <SlidersHorizontalIcon data-icon="inline-start" />
        <span>{m.kit_table_column_toggle_columns()}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            {m.kit_table_column_toggle_visible_columns()}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {table
            .getAllColumns()
            .filter((column) => column.getCanHide())
            .map((column) => (
              <DropdownMenuCheckboxItem
                key={column.id}
                data-testid={`column-toggle-${column.id}`}
                checked={column.getIsVisible()}
                onCheckedChange={(value) => column.toggleVisibility(!!value)}
              >
                {column.columnDef.meta?.label ?? column.id}
              </DropdownMenuCheckboxItem>
            ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
