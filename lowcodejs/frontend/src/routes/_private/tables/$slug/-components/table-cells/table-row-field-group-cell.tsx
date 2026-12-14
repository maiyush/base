import { useQuery } from '@tanstack/react-query'
import React from 'react'

import { Badge } from '#/components/ui/badge'
import { useTablePermission } from '#/hooks/use-table-permission'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { readList } from '#/lib/row-read'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { GroupRowsDataTable } from '../group-rows/group-rows-data-table'

type TableRowFieldGroupCellProps = {
  readonly row: WorkspaceRowShowResponse
  readonly field: WorkspaceFieldShowResponse
  readonly tableSlug: string
  readonly table?: WorkspaceTableShowResponse
  readonly variant?: 'cell' | 'detail'
}

export function TableRowFieldGroupCell({
  field,
  row,
  tableSlug,
  table: tableProp,
  variant = 'cell',
}: TableRowFieldGroupCellProps): React.JSX.Element {
  const groupSlug = field.group?.slug
  const tableQuery = useQuery(tableQueryOptions(tableSlug))
  const table = tableProp ?? tableQuery.data
  const permission = useTablePermission(table)
  const canManage = permission.can('UPDATE_FIELD')

  if (!groupSlug || !table) {
    return <span className="text-muted-foreground text-sm">-</span>
  }

  if (variant === 'detail') {
    return (
      <GroupRowsDataTable
        tableSlug={tableSlug}
        rowId={row._id}
        field={field}
        table={table}
        canManage={canManage}
      />
    )
  }

  const total = readList(row[field.slug]).length

  if (total === 0 && !canManage) {
    return <span className="text-muted-foreground text-sm">-</span>
  }

  return (
    <Badge
      data-slot="table-row-field-group-cell"
      data-testid="field-group-cell"
      variant="secondary"
    >
      {m.tables_table_row_field_group_cell_items({ count: total })}
    </Badge>
  )
}
