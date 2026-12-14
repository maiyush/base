import { formatFieldDate } from '#/lib/date-only'
import { FIELD_TYPE } from '#/lib/entity'
import { formatDate, formatDateShort } from '#/lib/i18n'
import { readText } from '#/lib/row-read'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

type TableRowDateCellProps = {
  readonly row: WorkspaceRowShowResponse
  readonly field: WorkspaceFieldShowResponse
}

export function TableRowDateCell({
  field,
  row,
}: TableRowDateCellProps): React.JSX.Element {
  const value = readText(row[field.slug])

  let displayValue = '-'
  let fullValue = '-'
  if (value) {
    if (
      field.type === FIELD_TYPE.CREATED_AT ||
      field.type === FIELD_TYPE.UPDATED_AT ||
      field.type === FIELD_TYPE.TRASHED_AT
    ) {
      // The system dates came in the long format ("06 de out de 2026 as
      // 14:03:22") and were cut by the column: short on the grid, long in the title.
      displayValue = formatDateShort(value)
      fullValue = formatDate(value)
    } else {
      displayValue = formatFieldDate(value, field.format)
      fullValue = displayValue
    }
  }

  return (
    <p
      data-slot="table-row-date-cell"
      data-testid="date-cell"
      className="text-muted-foreground text-sm truncate"
      title={fullValue}
    >
      {displayValue}
    </p>
  )
}
