import { FIELD_TYPE } from '#/lib/entity'
import { readField } from '#/lib/row-read'
import { getCategoryPath } from '#/lib/table'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import { TableRowBadgeList } from './table-row-badge-list'

type TableRowCategoryCellProps = {
  readonly row: WorkspaceRowShowResponse
  readonly field: WorkspaceFieldShowResponse
}

export function TableRowCategoryCell({
  field,
  row,
}: TableRowCategoryCellProps): React.JSX.Element {
  const values = readField(row, { ...field, type: FIELD_TYPE.CATEGORY })
  // The whole path (A > B > C): the leaf alone did not say which branch it belonged to
  // when two branches have children with the same name.
  const items = values
    .map((value) => ({
      id: value,
      path: getCategoryPath(field.category ?? [], value),
    }))
    .filter((item) => item.path.length > 0)

  return (
    <TableRowBadgeList
      data-slot="table-row-category-cell"
      data-testid="category-cell"
      values={items}
      renderLabel={(item) => item.path.join(' > ')}
      getKey={(item) => item.id}
    />
  )
}
