/**
 * Bars of tables created per month. Same: same presentation, different source.
 */
import { Bar, XAxis, YAxis, createHorizontalChart } from 'recharts'

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '#/components/ui/chart'
import type { ChartConfig } from '#/components/ui/chart'
import { m } from '#/paraglide/messages.js'

import { ChartDataTable } from './chart-data-table'

const chartConfig = {
  tables: {
    get label(): string {
      return m.app_dashboard_chart_tables_tables()
    },
    color: 'var(--chart-1)',
  },
} satisfies ChartConfig

type TablesPerMonth = {
  readonly month: string
  readonly tables: number
}

type ChartTablesProps = {
  readonly data: ReadonlyArray<TablesPerMonth>
}

// Typed chart: a wrong `dataKey` fails the typecheck instead of drawing nothing.
const TablesChart = createHorizontalChart<TablesPerMonth, string, number>()({
  XAxis,
  YAxis,
  Bar,
})

export function ChartTables({ data }: ChartTablesProps): React.JSX.Element {
  return (
    <Card data-testid="chart-tables">
      <CardHeader>
        <CardTitle>{m.app_dashboard_chart_tables_title()}</CardTitle>
        <CardDescription>
          {m.app_dashboard_chart_tables_description()}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ChartContainer
          config={chartConfig}
          className="h-50 w-full"
        >
          <TablesChart.BarChart
            data={data}
            accessibilityLayer
            title={m.app_dashboard_chart_tables_title()}
            desc={m.app_dashboard_chart_tables_description()}
          >
            <TablesChart.XAxis
              dataKey="month"
              tickLine={false}
              tickMargin={10}
              axisLine={false}
            />
            <TablesChart.YAxis
              tickLine={false}
              tickMargin={10}
              axisLine={false}
              allowDecimals={false}
            />
            <ChartTooltip content={<ChartTooltipContent />} />
            <TablesChart.Bar
              dataKey="tables"
              fill="var(--color-tables)"
              radius={6}
            />
          </TablesChart.BarChart>
        </ChartContainer>
        <ChartDataTable
          caption={m.app_dashboard_chart_tables_title()}
          labelHeader={m.app_dashboard_chart_tables_month()}
          valueHeader={m.app_dashboard_chart_tables_tables()}
          rows={data.map((point) => ({
            key: point.month,
            label: point.month,
            value: point.tables,
          }))}
        />
      </CardContent>
    </Card>
  )
}
