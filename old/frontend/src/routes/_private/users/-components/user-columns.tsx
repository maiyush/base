import type { ColumnDef } from '@tanstack/react-table'
import React from 'react'

import {
  DataTableColumnHeader,
  DataTableDate,
  selectColumn,
} from '#/components/common/table'
import type { DataTableFeatures } from '#/lib/data-table-features'
import { resolveGroupName } from '#/lib/labels'
import { metadataDisplayValue } from '#/lib/user-metadata'
import type { MetadataListColumn } from '#/lib/user-metadata'
import { m } from '#/paraglide/messages.js'
import type { AdministratorUserShowResponse } from '@lowcodejs/shared'

import { ActionsCell } from './user-actions-cell'
import { UserStatusBadge } from './user-view'

/** The route id, for the sorting headers. */
const ROUTE_ID = '/_private/users/'

export function buildColumns(params: {
  canTrash: boolean
  isMaster: boolean
  /** The metadata fields marked `visibleInList` (decision #44). */
  metadataColumns: ReadonlyArray<MetadataListColumn>
  isPending: boolean
  onSendToTrash: (user: AdministratorUserShowResponse) => void
  onRemoveFromTrash: (user: AdministratorUserShowResponse) => void
  onPermanentDelete: (user: AdministratorUserShowResponse) => void
}): Array<
  ColumnDef<DataTableFeatures, AdministratorUserShowResponse, unknown>
> {
  const cols: Array<
    ColumnDef<DataTableFeatures, AdministratorUserShowResponse, unknown>
  > = []

  if (params.canTrash) {
    cols.push(
      selectColumn<AdministratorUserShowResponse>({
        rowLabel: m.users_user_columns_select_user(),
      }),
    )
  }

  cols.push(
    {
      id: 'name',
      accessorKey: 'name',
      meta: { label: m.common_name(), orderKey: 'order-name' },
      header: () => (
        <DataTableColumnHeader
          title={m.common_name()}
          orderKey="order-name"
          routeId={ROUTE_ID}
        />
      ),
    },
    {
      id: 'email',
      accessorKey: 'email',
      meta: { label: 'E-mail', orderKey: 'order-email' },
      header: () => (
        <DataTableColumnHeader
          title="E-mail"
          orderKey="order-email"
          routeId={ROUTE_ID}
        />
      ),
    },
    {
      id: 'group',
      accessorKey: 'group.slug',
      meta: { label: m.common_group(), orderKey: 'order-group' },
      header: () => (
        <DataTableColumnHeader
          title={m.common_group()}
          orderKey="order-group"
          routeId={ROUTE_ID}
        />
      ),
      cell: ({ row }) => {
        const group = row.original.group
        return resolveGroupName(group) || group.slug
      },
    },
    {
      id: 'status',
      accessorKey: 'status',
      meta: { label: m.common_status(), orderKey: 'order-status' },
      header: () => (
        <DataTableColumnHeader
          title={m.common_status()}
          orderKey="order-status"
          routeId={ROUTE_ID}
        />
      ),
      cell: ({ row }): React.ReactElement => {
        return (
          <UserStatusBadge
            status={row.original.status}
            className="font-semibold"
          />
        )
      },
    },
    {
      id: 'createdAt',
      accessorKey: 'createdAt',
      meta: { label: m.common_created_at(), orderKey: 'order-created-at' },
      header: () => (
        <DataTableColumnHeader
          title={m.common_created_at()}
          orderKey="order-created-at"
          routeId={ROUTE_ID}
        />
      ),
      cell: ({ row }): React.ReactElement => {
        return <DataTableDate value={row.original.createdAt} />
      },
    },
  )

  // The API has no sort by metadata path: the header shows no order control.
  for (const { group, field } of params.metadataColumns) {
    cols.push({
      id: `metadata.${group.slug}.${field.slug}`,
      meta: { label: field.name },
      accessorFn: (user) =>
        metadataDisplayValue(field, user.metadata?.[group.slug]?.[field.slug]),
      header: () => (
        <DataTableColumnHeader
          title={field.name}
          routeId={ROUTE_ID}
        />
      ),
    })
  }

  if (params.canTrash) {
    cols.push({
      id: '_actions',
      enableHiding: false,
      enableResizing: false,
      size: 60,
      cell: ({ row }) => (
        <ActionsCell
          user={row.original}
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
