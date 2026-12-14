import {
  ActivityIcon,
  CalendarDotIcon,
  PencilIcon,
  PlusIcon,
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
import {
  logStatsQueryOptions,
  logsQueryOptions,
} from '#/integrations/tanstack-query/queries/logger'
import { settingQueryOptions } from '#/integrations/tanstack-query/queries/setting'
import {
  AUDIT_ACTION_TOGGLED_BY,
  AUDIT_LOG_ACTIONS_DEFAULT,
} from '#/lib/constant'
import { saveCsvFile } from '#/lib/csv-export'
import { detached } from '#/lib/detached'
import { FIELD_TYPE } from '#/lib/entity'
import { LOGGER_ACTION_LABEL, LOGGER_OBJECT_LABEL } from '#/lib/labels'
import { localTimeZone } from '#/lib/list-search'
import { STAT_ACCENT } from '#/lib/status-badge'
import { m } from '#/paraglide/messages.js'

import { ACTION_OPTIONS, OBJECT_OPTIONS, isToggleableAction } from './constants'
import { entriesToCsv } from './csv'
import { TableHistory } from './table-history'
import { logFilterParams } from '../-search'

const route = getRouteApi('/_private/logs/')

export function LogsTable(): React.JSX.Element {
  const navigate = route.useNavigate()
  const search = route.useSearch()
  const setting = useQuery(settingQueryOptions())

  // An action turned off in /settings returns nothing, so it is not offered in the
  // filter.
  const enabledActions =
    setting.data?.AUDIT_LOG_ACTIONS ?? AUDIT_LOG_ACTIONS_DEFAULT
  // The guard is not redundant: `enabledActions` only carries toggleable ones, so the
  // AI ones would never be there — and without it TS rejects the `includes`. ARCHIVE has
  // no key of its own: it shows when the action that turns it on (DELETE) is on.
  const actionOptions = ACTION_OPTIONS.filter((action) => {
    if (isToggleableAction(action)) return enabledActions.includes(action)
    const toggle = AUDIT_ACTION_TOGGLED_BY[action]
    return Boolean(toggle && enabledActions.includes(toggle))
  })

  const fieldFilters: Array<FilterField> = [
    {
      slug: 'actions',
      name: m.logs_table_history_action(),
      type: FIELD_TYPE.DROPDOWN,
      emptyFilter: false,
      multiple: true,
      dropdown: actionOptions.map((action) => ({
        id: action,
        label: LOGGER_ACTION_LABEL[action](),
        color: null,
      })),
    },
    {
      slug: 'objects',
      name: m.logs_table_history_object_type(),
      type: FIELD_TYPE.DROPDOWN,
      emptyFilter: false,
      multiple: true,
      dropdown: OBJECT_OPTIONS.map((type) => ({
        id: type,
        label: LOGGER_OBJECT_LABEL[type](),
        color: null,
      })),
    },
    {
      slug: 'user',
      name: m.common_user(),
      type: FIELD_TYPE.USER,
      emptyFilter: false,
      multiple: true,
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
  const filterParams = logFilterParams(search)
  const { data } = useSuspenseQuery(logsQueryOptions(deps))

  // The cards read the backend aggregate with the same filters as the listing,
  // without page or order. The time zone is the browser's: "Hoje" is the local day.
  const statsParams = {
    ...filterParams,
    timeZone: localTimeZone(),
  }
  const stats = useQuery(logStatsQueryOptions(statsParams))

  const entries = data.data
  const meta = data.meta

  const handleExport = (): void => {
    saveCsvFile(entriesToCsv(entries), 'historico-acoes', entries.length)
  }

  return (
    <ListShell
      data-testid="history-page"
      fields={fieldFilters}
      search={search}
    >
      {/* Row 1: title and count on the left, actions on the right; row 2: the
          KPIs. `sm:flex-col` because the header base is `sm:flex-row`, and an
          unprefixed `flex-col` would not win from `sm` up (same design
          as the error history). */}
      <ListShellHeader className="sm:flex-col sm:items-stretch sm:gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <PageHeader>
              <PageHeaderTitle>{m.logs_table_action_history()}</PageHeaderTitle>
            </PageHeader>

            <Badge
              variant="outline"
              data-testid="history-count-badge"
            >
              {m.logs_table_of({ count: entries.length, total: meta.total })}
            </Badge>
          </div>

          <ListShellActions>
            <ListShellFilterTrigger />
            <CsvDropdown
              testId="history-csv"
              disabled={entries.length === 0}
              onExport={handleExport}
            />
          </ListShellActions>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label={m.logs_table_total()}
            value={stats.data?.total ?? meta.total}
            icon={ActivityIcon}
          />
          <StatCard
            label={m.common_today()}
            value={stats.data?.today ?? 0}
            icon={CalendarDotIcon}
            accentClass={STAT_ACCENT.info}
          />
          <StatCard
            label={m.logs_table_edits()}
            value={stats.data?.byAction.UPDATE ?? 0}
            icon={PencilIcon}
            accentClass={STAT_ACCENT.warning}
          />
          <StatCard
            label={m.logs_table_additions()}
            value={stats.data?.byAction.CREATE ?? 0}
            icon={PlusIcon}
            accentClass={STAT_ACCENT.success}
          />
        </div>
      </ListShellHeader>

      <ListShellBody>
        <TableHistory data={entries} />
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
