import { ArrowElbowDownRightIcon, HouseIcon } from '@phosphor-icons/react'
import type { ColumnDef } from '@tanstack/react-table'
import React from 'react'

import {
  DataTableDate,
  selectColumn,
  sortableColumn,
} from '#/components/common/table'
import { Badge } from '#/components/ui/badge'
import type { DataTableFeatures } from '#/lib/data-table-features'
import { MENU_ITEM_TYPE } from '#/lib/entity'
import { MENU_TYPE_LABELS } from '#/lib/menu/menu'
import type { BadgeVariant } from '#/lib/status-badge'
import { m } from '#/paraglide/messages.js'
import type { AdministratorMenuShowResponse } from '@lowcodejs/shared'

import { ActionsCell } from './menu-actions-cell'
import { hasParent } from './menu-sort'

/** The route id, for the sorting headers. */
const ROUTE_ID = '/_private/menus/'

// Menu type -> Badge variant (tokens, not a fixed palette).
const MENU_TYPE_BADGE: Partial<
  Record<AdministratorMenuShowResponse['type'], BadgeVariant>
> = {
  [MENU_ITEM_TYPE.PAGE]: 'success',
  [MENU_ITEM_TYPE.TABLE]: 'warning',
  [MENU_ITEM_TYPE.FORM]: 'info',
  [MENU_ITEM_TYPE.EXTERNAL]: 'outline',
  [MENU_ITEM_TYPE.SEPARATOR]: 'secondary',
}

export function buildColumns(params: {
  canTrash: boolean
  isMaster: boolean
  getPositionLabel: (menu: AdministratorMenuShowResponse) => string
  onPermanentDelete: (menu: AdministratorMenuShowResponse) => void
}): Array<ColumnDef<DataTableFeatures, AdministratorMenuShowResponse>> {
  const cols: Array<
    ColumnDef<DataTableFeatures, AdministratorMenuShowResponse>
  > = []

  if (params.canTrash) {
    cols.push(
      selectColumn<AdministratorMenuShowResponse>({
        rowLabel: m.menus_menu_columns_select_menu(),
      }),
    )
  }

  cols.push(
    {
      id: 'order',
      accessorKey: 'order',
      size: 110,
      ...sortableColumn(ROUTE_ID, m.menus_menu_view_position, 'order-position'),
      cell: ({ row }) => (
        <span className="font-mono text-sm text-muted-foreground">
          {params.getPositionLabel(row.original)}
        </span>
      ),
    },
    {
      id: 'name',
      accessorKey: 'name',
      ...sortableColumn(ROUTE_ID, m.common_name, 'order-name'),
      cell: ({ row, getValue }) => {
        const positionLabel = params.getPositionLabel(row.original)
        let parentDepth = 0
        if (hasParent(row.original)) parentDepth = 1
        const depth = Math.max(parentDepth, positionLabel.split('.').length - 1)

        return (
          <span
            data-nested={depth > 0}
            className="inline-flex items-center gap-1.5 font-medium data-[nested=true]:text-muted-foreground"
          >
            {depth > 0 && (
              <span className="inline-flex items-center gap-0.5">
                {Array.from({ length: depth }).map((_, index) => (
                  <ArrowElbowDownRightIcon
                    key={index}
                    className="size-4 text-primary"
                  />
                ))}
              </span>
            )}
            {getValue<string>()}
            {row.original.isInitial && (
              <Badge
                variant="info"
                className="ml-1"
              >
                <HouseIcon data-icon="inline-start" />
                {m.menus_menu_columns_home()}
              </Badge>
            )}
          </span>
        )
      },
    },
    {
      id: 'slug',
      accessorKey: 'slug',
      ...sortableColumn(ROUTE_ID, () => 'Slug', 'order-slug'),
      cell: ({ getValue }) => (
        <span className="text-muted-foreground">{getValue<string>()}</span>
      ),
    },
    {
      id: 'type',
      accessorKey: 'type',
      ...sortableColumn(ROUTE_ID, m.common_type, 'order-type'),
      cell: ({ getValue }): React.ReactElement => {
        const type = getValue<AdministratorMenuShowResponse['type']>()
        return (
          <Badge
            variant={MENU_TYPE_BADGE[type] ?? 'secondary'}
            className="font-semibold"
          >
            {MENU_TYPE_LABELS[type]()}
          </Badge>
        )
      },
    },
    {
      id: 'owner',
      accessorFn: (row) => row.owner?.name,
      ...sortableColumn(ROUTE_ID, m.logs_table_history_created, 'order-owner'),
      cell: ({ getValue }) => (
        <span className="text-sm text-muted-foreground">
          {getValue<string>()}
        </span>
      ),
    },
    {
      id: 'createdAt',
      accessorKey: 'createdAt',
      ...sortableColumn(ROUTE_ID, m.common_created_at, 'order-created-at'),
      cell: ({ getValue }): React.ReactElement => {
        return <DataTableDate value={getValue<string | undefined>()} />
      },
    },
    {
      id: 'actions',
      enableHiding: false,
      enableResizing: false,
      size: 80,
      cell: ({ row }) => (
        <ActionsCell
          menu={row.original}
          isMaster={params.isMaster}
          onPermanentDelete={params.onPermanentDelete}
        />
      ),
    },
  )

  return cols
}
