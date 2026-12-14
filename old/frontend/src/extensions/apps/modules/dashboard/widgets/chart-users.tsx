/**
 * Pie of users by status, from the `apps/dashboard` extension module, with
 * what came from `GET /e/apps/dashboard/stats`.
 */
import { Pie, PieChart } from 'recharts'

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from '#/components/ui/chart'
import type { ChartConfig } from '#/components/ui/chart'
import { m } from '#/paraglide/messages.js'
import type { UserStatus } from '@lowcodejs/shared'

import { ChartDataTable } from './chart-data-table'

const chartConfig = {
  value: {
    get label(): string {
      return m.app_dashboard_chart_users_users()
    },
  },
  ACTIVE: {
    get label(): string {
      return m.app_dashboard_chart_users_active()
    },
    color: 'var(--chart-1)',
  },
  INACTIVE: {
    get label(): string {
      return m.app_dashboard_chart_users_inactive()
    },
    color: 'var(--chart-2)',
  },
} satisfies ChartConfig

type UsersByStatus = {
  readonly status: UserStatus
  readonly value: number
  readonly fill: string
}

type ChartUsersProps = {
  readonly data: ReadonlyArray<UsersByStatus>
}

export function ChartUsers({ data }: ChartUsersProps): React.JSX.Element {
  return (
    <Card data-testid="chart-users">
      <CardHeader>
        <CardTitle>{m.app_dashboard_chart_users_title()}</CardTitle>
        <CardDescription>
          {m.app_dashboard_chart_users_description()}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ChartContainer
          config={chartConfig}
          className="h-50 w-full"
        >
          <PieChart
            accessibilityLayer
            title={m.app_dashboard_chart_users_title()}
            desc={m.app_dashboard_chart_users_description()}
          >
            <ChartTooltip content={<ChartTooltipContent hideLabel />} />
            {/* `nameKey` shares the value generic with `dataKey`, so the
                value type covers the label (`string`) and the count. */}
            <Pie<UsersByStatus, number | string>
              data={data}
              dataKey="value"
              nameKey="status"
              innerRadius={50}
              strokeWidth={5}
            />
            <ChartLegend
              content={
                <ChartLegendContent
                  nameKey="status"
                  className="-translate-y-2 flex-wrap gap-2 [&>*]:justify-center"
                />
              }
            />
          </PieChart>
        </ChartContainer>
        <ChartDataTable
          caption={m.app_dashboard_chart_users_title()}
          labelHeader={m.common_status()}
          valueHeader={m.app_dashboard_chart_users_users()}
          rows={data.map((slice) => ({
            key: slice.status,
            label: chartConfig[slice.status].label,
            value: slice.value,
          }))}
        />
      </CardContent>
    </Card>
  )
}
