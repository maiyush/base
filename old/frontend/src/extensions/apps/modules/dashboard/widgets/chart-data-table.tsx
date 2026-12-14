import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { formatCount } from '#/lib/br-number'
import { m } from '#/paraglide/messages.js'

export type ChartDataRow = {
  readonly key: string
  readonly label: string
  readonly value: number
}

type ChartDataTableProps = {
  readonly caption: string
  readonly labelHeader: string
  readonly valueHeader: string
  readonly rows: ReadonlyArray<ChartDataRow>
}

/**
 * The same numbers as the chart, as a table behind "Ver como tabela": the
 * exact value no longer depends on hovering the tooltip, and screen readers
 * get rows instead of an SVG (frontend.md §10.9).
 */
export function ChartDataTable({
  caption,
  labelHeader,
  valueHeader,
  rows,
}: ChartDataTableProps): React.JSX.Element {
  return (
    <details
      data-slot="chart-data-table"
      className="mt-3 text-sm"
    >
      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
        {m.app_dashboard_chart_data_table_view_table()}
      </summary>
      <Table>
        <TableCaption className="sr-only">{caption}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{labelHeader}</TableHead>
            <TableHead
              scope="col"
              className="text-right"
            >
              {valueHeader}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.key}>
              <TableCell>{row.label}</TableCell>
              <TableCell className="text-right tabular-nums">
                {formatCount(row.value)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </details>
  )
}
