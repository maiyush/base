import type { ColumnDef } from '@tanstack/react-table'

import { DataTableColumnHeader } from '#/components/common/table'
import { Badge } from '#/components/ui/badge'
import type { BpmProcess } from '#/integrations/tanstack-query/queries/extensions/core'
import type { DataTableFeatures } from '#/lib/data-table-features'
import { formatDate } from '#/lib/i18n'
import { refName } from '#/lib/populated-ref'
import { m } from '#/paraglide/messages.js'

import type { ProcessActions } from './-process-actions-cell'
import { ProcessActionsCell } from './-process-actions-cell'
import { ROUTE_ID } from './-search'

export function buildColumns(
  params: ProcessActions,
): Array<ColumnDef<DataTableFeatures, BpmProcess>> {
  return [
    {
      id: 'title',
      accessorKey: 'title',
      meta: { label: m.common_title() },
      header: () => (
        <DataTableColumnHeader
          title={m.common_title()}
          orderKey="order-title"
          routeId={ROUTE_ID}
        />
      ),
      cell: ({ row, getValue }) => (
        <span className="inline-flex items-center gap-2 font-medium">
          {getValue<string>()}
          {row.original.elements.length > 0 && (
            <Badge variant="secondary">
              {m.bpm_process_columns_mapped({
                count: row.original.elements.length,
              })}
            </Badge>
          )}
        </span>
      ),
    },
    {
      id: 'owner',
      accessorFn: (row) => refName(row.owner),
      meta: { label: m.logs_table_history_created() },
      header: () => (
        <DataTableColumnHeader
          title={m.bpm_process_columns_created()}
          routeId={ROUTE_ID}
        />
      ),
      cell: ({ getValue }) => (
        <span className="text-muted-foreground">{getValue<string>()}</span>
      ),
    },
    {
      id: 'createdAt',
      accessorKey: 'createdAt',
      meta: { label: m.common_created_at() },
      header: () => (
        <DataTableColumnHeader
          title={m.common_created_at()}
          orderKey="order-created-at"
          routeId={ROUTE_ID}
        />
      ),
      cell: ({ getValue }) => (
        <span className="text-muted-foreground">
          {formatDate(getValue<string>())}
        </span>
      ),
    },
    {
      id: '_actions',
      enableHiding: false,
      enableResizing: false,
      size: 56,
      header: () => null,
      cell: ({ row }) => (
        <ProcessActionsCell
          process={row.original}
          {...params}
        />
      ),
    },
  ]
}
