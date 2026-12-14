import {
  ArrowCounterClockwiseIcon,
  ChecksIcon,
  EyeIcon,
} from '@phosphor-icons/react'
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
import { errorLogQueryOptions } from '#/integrations/tanstack-query/queries/logger'
import type { DataTableFeatures } from '#/lib/data-table-features'
import { m } from '#/paraglide/messages.js'
import type { AdministratorErrorLogShowResponse } from '@lowcodejs/shared'

import { useResolveErrorLog } from '../-use-resolve-error-log'
import { ROUTE_ID } from './constants'
import { ErrorLogUser } from './error-log-user'
import { StatusBadge } from './status-badge'

type ActionsCellProps = {
  readonly entry: AdministratorErrorLogShowResponse
  readonly onResolve: (entry: AdministratorErrorLogShowResponse) => void
}

function ActionsCell({
  entry,
  onResolve,
}: ActionsCellProps): React.JSX.Element {
  return (
    <RowActions label={m.error_logs_table_errors_error_actions()}>
      <DropdownMenuItem
        className="cursor-pointer"
        render={
          <Link
            to="/error-logs/$errorLogId"
            params={{ errorLogId: entry._id }}
          />
        }
      >
        <EyeIcon data-icon="inline-start" />
        <span>{m.common_view()}</span>
      </DropdownMenuItem>

      <DropdownMenuItem
        className="cursor-pointer"
        onClick={() => onResolve(entry)}
      >
        {!entry.resolved && (
          <>
            <ChecksIcon data-icon="inline-start" />
            <span>{m.error_logs_table_errors_mark_resolved()}</span>
          </>
        )}
        {entry.resolved && (
          <>
            <ArrowCounterClockwiseIcon data-icon="inline-start" />
            <span>{m.error_logs_table_errors_reopen()}</span>
          </>
        )}
      </DropdownMenuItem>
    </RowActions>
  )
}

function buildColumns(params: {
  onResolve: (entry: AdministratorErrorLogShowResponse) => void
}): Array<
  ColumnDef<DataTableFeatures, AdministratorErrorLogShowResponse, unknown>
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
      cell: ({ row }): React.JSX.Element => (
        <DataTableDate value={row.original.createdAt} />
      ),
    },
    {
      id: 'statusCode',
      accessorKey: 'statusCode',
      meta: { label: m.common_status() },
      header: () => (
        <DataTableColumnHeader
          title={m.common_status()}
          orderKey="order-status"
          routeId={ROUTE_ID}
        />
      ),
      cell: ({ row }): React.JSX.Element => (
        <StatusBadge status={row.original.statusCode} />
      ),
    },
    {
      id: 'user',
      accessorKey: 'user',
      meta: { label: m.common_user() },
      header: () => (
        <DataTableColumnHeader
          title={m.common_user()}
          routeId={ROUTE_ID}
        />
      ),
      cell: ({ row }): React.JSX.Element => {
        return <ErrorLogUser user={row.original.user} />
      },
    },
    {
      id: 'method',
      accessorKey: 'method',
      meta: { label: m.error_logs_table_errors_method() },
      header: () => (
        <DataTableColumnHeader
          title={m.error_logs_table_errors_method()}
          orderKey="order-method"
          routeId={ROUTE_ID}
        />
      ),
      cell: ({ row }): React.JSX.Element => (
        <Badge
          variant="secondary"
          className="font-mono font-semibold"
        >
          {row.original.method}
        </Badge>
      ),
    },
    {
      id: 'message',
      accessorKey: 'message',
      meta: { label: m.error_logs_table_errors_message() },
      size: 280,
      header: () => (
        <DataTableColumnHeader
          title={m.error_logs_table_errors_message()}
          routeId={ROUTE_ID}
        />
      ),
      cell: ({ row }): React.JSX.Element => (
        <span
          className="block max-w-70 truncate text-sm"
          title={row.original.message}
        >
          {row.original.message}
        </span>
      ),
    },
    {
      id: 'cause',
      accessorKey: 'cause',
      meta: { label: m.error_logs_table_errors_cause() },
      header: () => (
        <DataTableColumnHeader
          title={m.error_logs_table_errors_cause()}
          routeId={ROUTE_ID}
        />
      ),
      cell: ({ row }): React.JSX.Element => {
        const cause = row.original.cause
        if (!cause) {
          return (
            <span className="text-muted-foreground">
              {m.common_not_provided()}
            </span>
          )
        }
        return <span className="font-mono text-xs">{cause}</span>
      },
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
      cell: ({ row }): React.JSX.Element => (
        <span
          className="block max-w-55 truncate text-sm text-muted-foreground"
          title={row.original.url}
        >
          {row.original.url}
        </span>
      ),
    },
    {
      id: 'actions',
      enableHiding: false,
      enableResizing: false,
      size: 80,
      cell: ({ row }) => (
        <ActionsCell
          entry={row.original}
          onResolve={params.onResolve}
        />
      ),
    },
  ]
}

type Props = {
  readonly data: Array<AdministratorErrorLogShowResponse>
  readonly isResolvedView: boolean
  readonly onViewResolved: (show: boolean) => void
}

export function TableErrors({
  data,
  isResolvedView,
  onViewResolved,
}: Props): React.JSX.Element {
  const router = useRouter()
  const queryClient = useQueryClient()

  const navigateToErrorLog = (
    entry: AdministratorErrorLogShowResponse,
  ): void => {
    void router.navigate({
      to: '/error-logs/$errorLogId',
      params: { errorLogId: entry._id },
    })
  }

  const { mutate: resolveErrorLog } = useResolveErrorLog(onViewResolved)

  const handleResolve = (entry: AdministratorErrorLogShowResponse): void => {
    resolveErrorLog({ id: entry._id, resolved: !entry.resolved })
  }

  const columns = buildColumns({ onResolve: handleResolve })

  const table = useDataTable({
    data,
    columns,
    getRowId: (row) => row._id,
    persistKey: 'admin:error-logs',
    enableColumnResizing: true,
    initialColumnPinning: {
      end: ['actions'],
    },
  })

  let emptyMessage = m.error_logs_table_errors_empty_open()
  if (isResolvedView) {
    emptyMessage = m.error_logs_table_errors_empty_resolved()
  }

  return (
    <>
      <ListShellColumnToggle table={table} />
      <DataTable
        data-testid="error-logs-table"
        table={table}
        onRowClick={(entry) => navigateToErrorLog(entry)}
        onRowIntent={(entry) => {
          void queryClient
            .query({
              ...errorLogQueryOptions(entry._id),
              staleTime: 'static',
            })
            .catch(noop)
        }}
        emptyMessage={emptyMessage}
      />
    </>
  )
}
