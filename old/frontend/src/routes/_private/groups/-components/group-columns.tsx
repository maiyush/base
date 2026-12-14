import type { ColumnDef } from '@tanstack/react-table'
import React from 'react'

import { selectColumn, sortableColumn } from '#/components/common/table'
import { Badge } from '#/components/ui/badge'
import type { DataTableFeatures } from '#/lib/data-table-features'
import { isSystemGroup, resolveGroupName } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'
import type { AdministratorUserGroupShowResponse } from '@lowcodejs/shared'

import { ActionsCell } from './group-actions-cell'

/** The route id, for the sorting headers. */
const ROUTE_ID = '/_private/groups/'

export function buildColumns(params: {
  canTrash: boolean
  isMaster: boolean
  isPending: boolean
  onSendToTrash: (group: AdministratorUserGroupShowResponse) => void
  onRemoveFromTrash: (group: AdministratorUserGroupShowResponse) => void
  onPermanentDelete: (group: AdministratorUserGroupShowResponse) => void
}): Array<
  ColumnDef<DataTableFeatures, AdministratorUserGroupShowResponse, unknown>
> {
  const cols: Array<
    ColumnDef<DataTableFeatures, AdministratorUserGroupShowResponse, unknown>
  > = []

  if (params.canTrash) {
    cols.push(
      selectColumn<AdministratorUserGroupShowResponse>({
        rowLabel: m.groups_group_columns_select_group(),
        isSelectable: (group) => !isSystemGroup(group),
      }),
    )
  }

  cols.push(
    {
      id: 'name',
      accessorKey: 'name',
      ...sortableColumn(ROUTE_ID, m.common_name, 'order-name'),
      cell: ({ row }): React.ReactElement => {
        const group = row.original
        return (
          <span className="inline-flex items-center gap-2">
            {resolveGroupName(group)}
            {/* A system group is neither edited nor sent to the trash: the badge
                says so before the actions menu comes without the options. */}
            {isSystemGroup(group) && (
              <Badge variant="secondary">
                {m.groups_group_columns_system()}
              </Badge>
            )}
          </span>
        )
      },
    },
    {
      id: 'description',
      accessorKey: 'description',
      ...sortableColumn(ROUTE_ID, m.common_description, 'order-description'),
      cell: ({ row }) => (
        <span className="truncate max-w-xs block">
          {row.original.description || m.common_no_description()}
        </span>
      ),
    },
  )

  if (params.canTrash) {
    cols.push({
      id: '_actions',
      enableHiding: false,
      enableResizing: false,
      size: 60,
      cell: ({ row }) => (
        <ActionsCell
          group={row.original}
          isMaster={params.isMaster}
          isPending={params.isPending}
          onSendToTrash={params.onSendToTrash}
          onRemoveFromTrash={params.onRemoveFromTrash}
          onPermanentDelete={params.onPermanentDelete}
        />
      ),
    })
  }

  return cols
}
