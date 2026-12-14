import * as React from 'react'

import { getDropdownContrastStyle } from '#/lib/chip-color'
import { FIELD_TYPE } from '#/lib/entity'
import { readField } from '#/lib/row-read'
import { getDropdownItem } from '#/lib/table'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import { TableRowBadgeList } from './table-row-badge-list'

type TableRowDropdownCellProps = {
  readonly row: WorkspaceRowShowResponse
  readonly field: WorkspaceFieldShowResponse
}

export function TableRowDropdownCell({
  field,
  row,
}: TableRowDropdownCellProps): React.JSX.Element {
  const values = readField(row, { ...field, type: FIELD_TYPE.DROPDOWN })

  const items = values.map((value) =>
    getDropdownItem(field.dropdown ?? [], value),
  )

  if (items.length === 0) {
    return <span className="text-muted-foreground text-sm">-</span>
  }

  return (
    <div
      data-slot="table-row-dropdown-cell"
      data-testid="dropdown-cell"
      className="min-w-0"
    >
      <TableRowBadgeList
        values={items}
        renderLabel={(item) => item?.label}
        getKey={(item, index) => item?.id ?? index}
        getStyle={(item) => getDropdownContrastStyle(item?.color)}
      />
    </div>
  )
}
