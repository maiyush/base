import {
  CalendarDotIcon,
  ChecksIcon,
  TrayIcon,
  WarningCircleIcon,
  WarningIcon,
  WarningOctagonIcon,
} from '@phosphor-icons/react'
import { useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import React from 'react'

import { CsvDropdown } from '#/components/common/csv-dropdown'
import {
  ListShell,
  ListShellActions,
  ListShellBody,
  ListShellFilterTrigger,
  ListShellFooter,
  ListShellHeader,
} from '#/components/common/list-shell'
import type { FilterField } from '#/components/common/list-shell/list-shell-context'
import { PageHeader, PageHeaderTitle } from '#/components/common/page-shell'
import { StatCard } from '#/components/common/stat-card'
import { Badge } from '#/components/ui/badge'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import {
  errorLogStatsQueryOptions,
  errorLogsQueryOptions,
} from '#/integrations/tanstack-query/queries/logger'
import { saveCsvFile } from '#/lib/csv-export'
import { detached } from '#/lib/detached'
import { FIELD_TYPE } from '#/lib/entity'
import { localTimeZone } from '#/lib/list-search'
import { STAT_ACCENT } from '#/lib/status-badge'
import { m } from '#/paraglide/messages.js'

import { TableErrors } from './table-errors'
import { errorLogFilterParams } from '../-search'
import { STATUS_OPTIONS } from './constants'
import { entriesToCsv } from './csv'

const route = getRouteApi('/_private/error-logs/')

export function ErrorLogsTable(): React.JSX.Element {
  const navigate = route.useNavigate()
  const search = route.useSearch()

  const isResolvedView = search.resolved === 'true'
  const fieldFilters: Array<FilterField> = [
    {
      slug: 'statuses',
      name: m.common_status(),
      type: FIELD_TYPE.DROPDOWN,
      emptyFilter: false,
      multiple: true,
      dropdown: STATUS_OPTIONS.map((status) => ({
        id: status.id,
        label: status.label,
        color: null,
      })),
    },
    {
      slug: 'date-range',
      name: m.common_date(),
      type: FIELD_TYPE.DATE,
      emptyFilter: false,
      multiple: false,
    },
  ]

  // The loader input (`loaderDeps`), not the raw `search`: both build the
  // request in `-search.ts`, so the screen reads the cache the loader filled.
  const deps = route.useLoaderDeps()
  const filterParams = errorLogFilterParams(search)
  const { data } = useSuspenseQuery(errorLogsQueryOptions(deps))

  // The cards read the backend aggregate with the same filters as the listing.
  // The time zone is the browser's: "Hoje" is the local day.
  const statsParams = {
    ...filterParams,
    timeZone: localTimeZone(),
  }
  const stats = useQuery(errorLogStatsQueryOptions(statsParams))

  const entries = data.data
  const meta = data.meta

  const handleExport = (): void => {
    saveCsvFile(entriesToCsv(entries), 'historico-erros', entries.length)
  }

  const viewResolved = (show: boolean): void => {
    if (show) {
      void navigate({
        search: (prev) => ({ ...prev, resolved: 'true', page: 1 }),
      })
      return
    }
    void navigate({
      search: (prev) => ({ ...prev, resolved: undefined, page: 1 }),
    })
  }

  return (
    <ListShell
      data-testid="error-logs-page"
      fields={fieldFilters}
      search={search}
    >
      <ListShellHeader className="gap-3 sm:flex-col sm:items-stretch sm:gap-3">
        {/* Row 1: title and actions; row 2: the cards. */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center justify-between gap-2 sm:justify-start">
            <PageHeader>
              <PageHeaderTitle>
                {m.error_logs_table_error_history()}
              </PageHeaderTitle>
            </PageHeader>

            <Badge
              variant="outline"
              data-testid="error-logs-count-badge"
            >
              {m.error_logs_table_of({
                count: entries.length,
                total: meta.total,
              })}
            </Badge>
          </div>

          <ListShellActions>
            <ToggleGroup
              data-testid="error-logs-resolved-toggle"
              variant="outline"
              size="sm"
              aria-label={m.error_logs_table_error_status()}
              value={[(isResolvedView && 'resolved') || 'open']}
              onValueChange={(value): void => {
                // Clicking the active view returns empty: it stays active.
                const [next] = value
                if (next === 'resolved') viewResolved(true)
                if (next === 'open') viewResolved(false)
              }}
            >
              <ToggleGroupItem value="open">
                <TrayIcon data-icon="inline-start" />
                {m.error_logs_table_open()}
              </ToggleGroupItem>
              <ToggleGroupItem value="resolved">
                <ChecksIcon data-icon="inline-start" />
                {m.error_logs_table_resolved()}
              </ToggleGroupItem>
            </ToggleGroup>
            <ListShellFilterTrigger />
            <CsvDropdown
              testId="error-logs-csv"
              disabled={entries.length === 0}
              onExport={handleExport}
            />
          </ListShellActions>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label={m.error_logs_table_total()}
            value={stats.data?.total ?? meta.total}
            icon={WarningIcon}
          />
          <StatCard
            label={m.common_today()}
            value={stats.data?.today ?? 0}
            icon={CalendarDotIcon}
            accentClass={STAT_ACCENT.info}
          />
          <StatCard
            label={m.error_logs_table_server()}
            value={stats.data?.server ?? 0}
            icon={WarningOctagonIcon}
            accentClass={STAT_ACCENT.destructive}
          />
          <StatCard
            label={m.error_logs_table_client()}
            value={stats.data?.client ?? 0}
            icon={WarningCircleIcon}
            accentClass={STAT_ACCENT.warning}
          />
        </div>
      </ListShellHeader>

      <ListShellBody>
        <TableErrors
          data={entries}
          isResolvedView={isResolvedView}
          onViewResolved={viewResolved}
        />
      </ListShellBody>

      <ListShellFooter
        meta={meta}
        page={search.page}
        perPage={search.perPage}
        onPageChange={detached((page) =>
          navigate({ search: (prev) => ({ ...prev, page }) }),
        )}
        onPerPageChange={detached((perPage) =>
          navigate({ search: (prev) => ({ ...prev, perPage, page: 1 }) }),
        )}
      />
    </ListShell>
  )
}
