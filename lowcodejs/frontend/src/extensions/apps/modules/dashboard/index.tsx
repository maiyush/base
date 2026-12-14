import {
  FileTextIcon,
  TableIcon,
  UserCheckIcon,
  UsersIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import React from 'react'

import {
  PageHeader,
  PageHeaderTitle,
  PageShell,
  PageShellContent,
  PageShellHeader,
} from '#/components/common/page-shell'
import { LoadError } from '#/components/common/route-status'
import { dashboardStatsQueryOptions } from '#/integrations/tanstack-query/queries/extensions/apps'
import { detached } from '#/lib/detached'
import { progressPercent } from '#/lib/progress'
import { m } from '#/paraglide/messages.js'

import { DashboardContentSkeleton } from './dashboard-skeleton'
import { RecentActivity } from './recent-activity'
import { ChartTables, ChartUsers, MetricCard } from './widgets'

export default function DashboardModule(): React.JSX.Element {
  const stats = useQuery(dashboardStatsQueryOptions())

  let activeUsersDescription: string | undefined
  if (stats.status === 'success' && stats.data.totals.users > 0) {
    const { activeUsers, users } = stats.data.totals
    activeUsersDescription = m.app_dashboard_active_users_share({
      percent: progressPercent(activeUsers, users),
    })
  }

  return (
    <PageShell data-testid="module-dashboard">
      <PageShellHeader>
        <PageHeader>
          <PageHeaderTitle>
            {m.app_dashboard_dashboard_dashboard()}
          </PageHeaderTitle>
        </PageHeader>
      </PageShellHeader>

      <PageShellContent className="p-4">
        {stats.status === 'pending' && <DashboardContentSkeleton />}

        {stats.status === 'error' && (
          <LoadError
            message={stats.error.message}
            refetch={detached(() => stats.refetch())}
          />
        )}

        {stats.status === 'success' && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCard
                title={m.app_dashboard_dashboard_total_tables()}
                value={stats.data.totals.tables}
                icon={TableIcon}
              />
              <MetricCard
                title={m.app_dashboard_dashboard_total_users()}
                value={stats.data.totals.users}
                icon={UsersIcon}
              />
              <MetricCard
                title={m.app_dashboard_dashboard_total_records()}
                value={stats.data.totals.records}
                icon={FileTextIcon}
              />
              <MetricCard
                title={m.app_dashboard_dashboard_active_users()}
                value={stats.data.totals.activeUsers}
                icon={UserCheckIcon}
                description={activeUsersDescription}
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <ChartTables data={stats.data.tablesPerMonth} />
              <ChartUsers data={stats.data.usersByStatus} />
            </div>

            <RecentActivity data={stats.data.recentActivity} />
          </div>
        )}
      </PageShellContent>
    </PageShell>
  )
}
