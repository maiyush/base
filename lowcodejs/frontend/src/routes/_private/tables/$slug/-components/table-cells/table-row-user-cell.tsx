import { readItems, readLabel } from '#/lib/row-read'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

type TableRowUserCellProps = {
  readonly row: WorkspaceRowShowResponse
  readonly field: WorkspaceFieldShowResponse
}

export function TableRowUserCell({
  field,
  row,
}: TableRowUserCellProps): React.JSX.Element {
  const values = readItems(row[field.slug]).map((item) => readLabel(item))

  return (
    <p
      data-slot="table-row-user-cell"
      data-testid="user-cell"
      className="text-muted-foreground text-sm max-w-sm truncate"
    >
      {values.length > 0 && values.join(', ')}
      {values.length === 0 && '-'}
    </p>
  )
}
