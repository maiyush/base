import type { UseQueryResult } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import React from 'react'

import { AccessDenied, LoadError } from '#/components/common/route-status'
import type { useTablePermission } from '#/hooks/use-table-permission'
import { detached } from '#/lib/detached'
import type { TableAction } from '#/lib/table-access'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

/**
 * What the table configuration screens (field, methods) show before the
 * content: the skeleton while the table and the permission load, the load
 * error, and "Acesso negado" without the `action`. `null` releases the screen.
 *
 * The error comes before the permission: without the table, `can()` gets `undefined` and
 * returns `false`, and the network failure (or the 404) showed as "Acesso negado"
 * -- the person would ask permission for something that just did not load.
 */
export function tableGateFallback({
  table,
  permission,
  action,
  skeleton,
}: {
  readonly table: UseQueryResult<WorkspaceTableShowResponse>
  readonly permission: ReturnType<typeof useTablePermission>
  readonly action: TableAction
  readonly skeleton: React.JSX.Element
}): React.JSX.Element | null {
  if (table.status === 'pending' || permission.isLoading) return skeleton

  if (table.status === 'error') {
    return (
      <div className="p-4">
        <LoadError
          message={m.tables_table_gate_error_fetching_table_data()}
          refetch={detached(table.refetch)}
        />
      </div>
    )
  }

  if (!permission.can(action)) return <AccessDenied />

  return null
}

/**
 * Back from these screens enters the table data view, not the fixed FormShell
 * `back`.
 */
export function useBackToTable(slug: string): () => void {
  const navigate = useNavigate()
  return () => {
    void navigate({ to: '/tables/$slug', params: { slug }, replace: true })
  }
}
