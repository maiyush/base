import { resolveGroupName } from '#/lib/labels'
import { readGroups } from '#/lib/row-read'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import { TableRowBadgeList } from './table-row-badge-list'

type TableRowUserGroupCellProps = {
  readonly row: WorkspaceRowShowResponse
  readonly field: WorkspaceFieldShowResponse
}

export function TableRowUserGroupCell({
  field,
  row,
}: TableRowUserGroupCellProps): React.JSX.Element {
  const values = readGroups(row[field.slug])

  return (
    <TableRowBadgeList
      data-slot="table-row-user-group-cell"
      data-testid="user-group-cell"
      values={values}
      renderLabel={(group) => resolveGroupName(group)}
      getKey={(group) => group._id}
    />
  )
}
