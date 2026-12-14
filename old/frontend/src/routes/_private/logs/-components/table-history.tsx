import { ArrowSquareOutIcon, EyeIcon } from '@phosphor-icons/react'
import { noop, useQueryClient } from '@tanstack/react-query'
import { Link, useRouter } from '@tanstack/react-router'
import type { ColumnDef } from '@tanstack/react-table'
import React from 'react'

import { ListShellColumnToggle } from '#/components/common/list-shell'
import { RowActions } from '#/components/common/row-actions'
import {
  DataTable,
  DataTableColumnHeader,
  DataTableDate,
} from '#/components/common/table'
import { Badge } from '#/components/ui/badge'
import { DropdownMenuItem } from '#/components/ui/dropdown-menu'
import { useDataTable } from '#/hooks/use-data-table'
import { useSession } from '#/hooks/use-session'
import { logQueryOptions } from '#/integrations/tanstack-query/queries/logger'
import type { DataTableFeatures } from '#/lib/data-table-features'
import { resolveLoggerNavigateTarget } from '#/lib/logger-route'
import { m } from '#/paraglide/messages.js'
import type { AdministratorAuditLogShowResponse } from '@lowcodejs/shared'

import { ActionBadge } from './action-badge'
import { ROUTE_ID, loggerObjectName, loggerObjectTypeLabel } from './constants'

type ActionsCellProps = {
  readonly entry: AdministratorAuditLogShowResponse
}

function ActionsCell({ entry }: ActionsCellProps): React.JSX.Element {
  const targetLink = resolveLoggerNavigateTarget(entry)
  return (
    <RowActions label={m.logs_table_history_log_actions()}>
      <DropdownMenuItem
        className="cursor-pointer"
        render={
          <Link
            to="/logs/$logId"
            params={{ logId: entry._id }}
          />
        }
      >
        <EyeIcon data-icon="inline-start" />
        <span>{m.common_view()}</span>
      </DropdownMenuItem>

      {targetLink && (
        <DropdownMenuItem
          className="cursor-pointer"
          render={<Link {...targetLink} />}
        >
          <ArrowSquareOutIcon data-icon="inline-start" />
          <span>{m.logs_table_history_open_destination()}</span>
        </DropdownMenuItem>
      )}
    </RowActions>
  )
}

function NotInformed(): React.JSX.Element {
  return (
    <span className="text-xs italic text-muted-foreground">
      {m.common_not_provided()}
    </span>
  )
}

function UserRefCell({
  user,
}: {
  readonly user: AdministratorAuditLogShowResponse['creator']
}): React.JSX.Element {
  if (!user) {
    return <NotInformed />
  }
  return (
    <span
      className="inline-flex items-center gap-1.5 font-medium"
      title={user.email}
    >
      {user.name}
    </span>
  )
}

function DateRefCell({
  value,
}: {
  readonly value: string | null
}): React.JSX.Element {
  if (!value) {
    return <NotInformed />
  }
  return <DataTableDate value={value} />
}

function buildColumns(params: {
  currentUserId: string
}): Array<
  ColumnDef<DataTableFeatures, AdministratorAuditLogShowResponse, unknown>
> {
  return [
    {
      id: 'createdAt',
      accessorKey: 'createdAt',
      meta: { label: m.common_date() },
      header: () => (
        <DataTableColumnHeader
          title={m.common_date()}
          orderKey="order-created-at"
          routeId={ROUTE_ID}
        />
      ),
      cell: ({ row }): React.ReactElement => {
        return <DataTableDate value={row.original.createdAt} />
      },
    },
    {
      id: 'user',
      accessorKey: 'user',
      meta: { label: m.common_user() },
      header: () => (
        <DataTableColumnHeader
          title={m.common_user()}
          orderKey="order-user"
          routeId={ROUTE_ID}
        />
      ),
      cell: ({ row }): React.JSX.Element => {
        const user = row.original.user
        if (!user) {
          return (
            <span className="text-xs italic text-muted-foreground">
              {m.logs_table_history_anonymous()}
            </span>
          )
        }
        const isMine = user._id === params.currentUserId
        return (
          <span
            data-mine={isMine}
            className="inline-flex items-center gap-1.5 font-medium data-[mine=true]:text-primary"
            title={user.email}
          >
            {user.name}
            {isMine && (
              <Badge variant="info">{m.logs_table_history_you()}</Badge>
            )}
          </span>
        )
      },
    },
    {
      id: 'action',
      accessorKey: 'action',
      meta: { label: m.logs_table_history_action() },
      header: () => (
        <DataTableColumnHeader
          title={m.logs_table_history_action()}
          orderKey="order-action"
          routeId={ROUTE_ID}
        />
      ),
      cell: ({ row }): React.JSX.Element => (
        <ActionBadge action={row.original.action} />
      ),
    },
    {
      id: 'object',
      accessorKey: 'object',
      meta: { label: m.logs_table_history_object_type() },
      header: () => (
        <DataTableColumnHeader
          title={m.logs_table_history_object_type()}
          orderKey="order-object"
          routeId={ROUTE_ID}
        />
      ),
      cell: ({ row }): React.ReactElement => {
        return (
          <Badge
            variant="secondary"
            className="font-semibold"
          >
            {loggerObjectTypeLabel(row.original.object)}
          </Badge>
        )
      },
    },
    {
      id: 'object_id',
      accessorKey: 'object_id',
      meta: { label: m.logs_table_history_object() },
      header: () => (
        <DataTableColumnHeader
          title={m.logs_table_history_object()}
          orderKey="order-object-id"
          routeId={ROUTE_ID}
        />
      ),
      cell: ({ row }): React.JSX.Element => {
        const id = row.original.object_id
        // Without a resolved label (object deleted), falls back to the saved body `name`.
        const label = loggerObjectName(row.original)
        if (!id) {
          return (
            <span className="text-muted-foreground">
              {m.common_not_provided()}
            </span>
          )
        }
        // The label (table name, record title, menu/user/
        // group name) first; the id goes in the tooltip and in smaller type.
        if (label) {
          return (
            <span
              className="flex flex-col"
              title={id}
            >
              <span className="truncate font-medium">{label}</span>
              <span className="truncate font-mono text-meta text-muted-foreground">
                {id}
              </span>
            </span>
          )
        }
        return <span className="font-mono text-xs">{id}</span>
      },
    },
    {
      id: 'creator',
      accessorKey: 'creator',
      meta: { label: m.logs_table_history_created() },
      header: () => (
        <DataTableColumnHeader
          title={m.logs_table_history_created()}
          routeId={ROUTE_ID}
        />
      ),
      cell: ({ row }): React.JSX.Element => (
        <UserRefCell user={row.original.creator} />
      ),
    },
    {
      id: 'objectCreatedAt',
      accessorKey: 'objectCreatedAt',
      meta: { label: m.common_created_at() },
      header: () => (
        <DataTableColumnHeader
          title={m.common_created_at()}
          routeId={ROUTE_ID}
        />
      ),
      cell: ({ row }): React.JSX.Element => (
        <DateRefCell value={row.original.objectCreatedAt} />
      ),
    },
    {
      id: 'updater',
      accessorKey: 'updater',
      meta: { label: m.logs_table_history_modified_2() },
      header: () => (
        <DataTableColumnHeader
          title={m.logs_table_history_modified_2()}
          routeId={ROUTE_ID}
        />
      ),
      cell: ({ row }): React.JSX.Element => (
        <UserRefCell user={row.original.updater} />
      ),
    },
    {
      id: 'objectUpdatedAt',
      accessorKey: 'objectUpdatedAt',
      meta: { label: m.logs_table_history_modified() },
      header: () => (
        <DataTableColumnHeader
          title={m.logs_table_history_modified()}
          routeId={ROUTE_ID}
        />
      ),
      cell: ({ row }): React.JSX.Element => (
        <DateRefCell value={row.original.objectUpdatedAt} />
      ),
    },
    {
      id: 'url',
      accessorKey: 'url',
      meta: { label: 'URL' },
      size: 240,
      header: () => (
        <DataTableColumnHeader
          title="URL"
          orderKey="order-url"
          routeId={ROUTE_ID}
        />
      ),
      cell: ({ row }): React.JSX.Element => {
        const entry = row.original
        const targetLink = resolveLoggerNavigateTarget(entry)
        if (!targetLink) {
          return (
            <span
              className="block max-w-55 truncate text-sm text-muted-foreground"
              title={entry.url}
            >
              {entry.url}
            </span>
          )
        }
        return (
          <Link
            {...targetLink}
            onClick={(e) => e.stopPropagation()}
            title={entry.url}
            className="block max-w-55 truncate text-left text-sm text-primary hover:underline"
          >
            {entry.url}
          </Link>
        )
      },
    },
    {
      id: 'actions',
      enableHiding: false,
      enableResizing: false,
      size: 80,
      cell: ({ row }) => <ActionsCell entry={row.original} />,
    },
  ]
}

type Props = {
  readonly data: Array<AdministratorAuditLogShowResponse>
}

export function TableHistory({ data }: Props): React.JSX.Element {
  const router = useRouter()
  const queryClient = useQueryClient()
  const auth = useSession()
  const currentUserId = auth.user?._id ?? ''

  const navigateToLog = (entry: AdministratorAuditLogShowResponse): void => {
    void router.navigate({
      to: '/logs/$logId',
      params: { logId: entry._id },
    })
  }

  const columns = buildColumns({ currentUserId })

  const table = useDataTable({
    data,
    columns,
    getRowId: (row) => row._id,
    persistKey: 'admin:history',
    // Created/modified by/at belong to the referenced record and only exist for
    // ROW: on the other logs they were four "Nao informado" columns. Hidden by
    // default; the column selector brings them back.
    initialColumnVisibility: {
      creator: false,
      objectCreatedAt: false,
      updater: false,
      objectUpdatedAt: false,
    },
    enableColumnResizing: true,
    initialColumnPinning: {
      end: ['actions'],
    },
  })

  const emptyMessage = m.logs_table_history_empty()

  return (
    <>
      <ListShellColumnToggle table={table} />
      <DataTable
        data-testid="history-table"
        table={table}
        onRowClick={(entry) => navigateToLog(entry)}
        onRowIntent={(entry) => {
          void queryClient
            .query({
              ...logQueryOptions(entry._id),
              staleTime: 'static',
            })
            .catch(noop)
        }}
        emptyMessage={emptyMessage}
      />
    </>
  )
}
