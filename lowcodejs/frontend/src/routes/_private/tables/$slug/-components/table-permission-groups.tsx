import type React from 'react'

import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { TABLE_PERMISSION_GROUPS } from '#/lib/constant'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

export type TablePermissionAction =
  (typeof TABLE_PERMISSION_GROUPS)[number]['actions'][number]

/**
 * The compact grid (Action | Who) of the table permissions, grouped by
 * Table / Field / Record. The row of each action belongs to the caller: read mode on the
 * detail, the binding select on edit.
 */
export function TablePermissionGroups({
  renderAction,
  ...props
}: Merge<
  React.ComponentProps<typeof Table>,
  { readonly renderAction: (action: TablePermissionAction) => React.ReactNode }
>): React.JSX.Element {
  return (
    <div className="rounded-lg border">
      <Table {...props}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="text-muted-foreground">
              {m.tables_table_permission_groups_action()}
            </TableHead>
            <TableHead className="text-muted-foreground">
              {m.tables_table_permission_groups_who()}
            </TableHead>
          </TableRow>
        </TableHeader>
        {TABLE_PERMISSION_GROUPS.map((group) => (
          <TableBody key={group.label}>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead
                scope="colgroup"
                colSpan={2}
                className="h-8 text-xs uppercase tracking-wide text-muted-foreground"
              >
                {group.label}
              </TableHead>
            </TableRow>
            {group.actions.map(renderAction)}
          </TableBody>
        ))}
      </Table>
    </div>
  )
}
