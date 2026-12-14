import type { UseQueryResult } from '@tanstack/react-query'
import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import type React from 'react'

import {
  FormShell,
  FormShellHeader,
  FormShellTitle,
} from '#/components/common/form-shell'
import { PageShell, PageShellContent } from '#/components/common/page-shell'
import { AccessDenied, LoadError } from '#/components/common/route-status'
import { ScrollArea } from '#/components/ui/scroll-area'
import { useTablePermission } from '#/hooks/use-table-permission'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { detached } from '#/lib/detached'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

import { TableFieldsDetailSkeleton } from './detail-fields-skeleton'
import { TableView } from './detail-view'
import { TableDetailActions } from './table-detail-actions'
import { useBackToTable } from './table-gate'

const route = getRouteApi('/_private/tables/$slug/detail/')

export const TABLES_BACK = {
  to: '/tables',
  search: { page: 1, perPage: 50 },
} as const

/**
 * What the detail and the edit of a table show before their content: the
 * skeleton while the table and the permission load, the load error, and
 * "Acesso negado" without `UPDATE_TABLE`. With none of them, the table.
 */
export function tableDetailGate(
  read: UseQueryResult<WorkspaceTableShowResponse>,
  permission: ReturnType<typeof useTablePermission>,
):
  | { readonly kind: 'fallback'; readonly fallback: React.JSX.Element }
  | { readonly kind: 'ready'; readonly table: WorkspaceTableShowResponse } {
  if (read.status === 'pending' || permission.isLoading) {
    return { kind: 'fallback', fallback: <TableFieldsDetailSkeleton /> }
  }

  // Error before permission: without the table, `can()` returns `false` and the
  // load failure showed as "Acesso negado".
  if (read.status === 'error') {
    return {
      kind: 'fallback',
      fallback: (
        <PageShell>
          <PageShellContent>
            <LoadError
              message={m.tables_detail_error_fetching_table_data()}
              refetch={detached(read.refetch)}
            />
          </PageShellContent>
        </PageShell>
      ),
    }
  }

  if (!permission.can('UPDATE_TABLE')) {
    return { kind: 'fallback', fallback: <AccessDenied /> }
  }

  return { kind: 'ready', table: read.data }
}

export function TableDetail(): React.JSX.Element {
  const { slug } = route.useParams()
  const read = useQuery(tableQueryOptions(slug))
  const permission = useTablePermission(read.data)
  const goBack = useBackToTable(slug)

  const gate = tableDetailGate(read, permission)
  if (gate.kind === 'fallback') return gate.fallback

  // In read mode, discarding is leaving the screen -- the FormShell default.
  return (
    <FormShell
      data-testid="table-detail-view-page"
      formId="table-detail"
      back={TABLES_BACK}
      onBack={goBack}
    >
      <FormShellHeader borderBottom={false}>
        <FormShellTitle>{m.tables_detail_table_details()}</FormShellTitle>

        {/* The actions live in the header, as on the user and group detail. */}
        <TableDetailActions
          table={gate.table}
          permission={permission}
        />
      </FormShellHeader>

      {/* No 'Voltar' footer in read mode: it repeated the header arrow. */}
      {/* Read-only: no focusable child, so the scroller itself takes the tab
          while it overflows (Base UI viewport; axe `scrollable-region-focusable`,
          `_standards/frontend.md` §10.4). */}
      <PageShellContent className="overflow-hidden">
        <ScrollArea className="min-h-0 flex-1">
          <TableView data={gate.table} />
        </ScrollArea>
      </PageShellContent>
    </FormShell>
  )
}
