import type React from 'react'

import { TruncatedText } from '#/components/common/truncated-text'
import { resolveFieldLabel } from '#/lib/table'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import { renderFieldCell } from '../table-cells/field-cell-renderers'

/** The cell of a card view (card and mosaic). */
export type TableViewCellProps = {
  readonly field: WorkspaceFieldShowResponse
  readonly row: WorkspaceRowShowResponse
  readonly tableSlug: string
}

export function TableViewCell({
  field,
  row,
  tableSlug,
}: TableViewCellProps): React.JSX.Element {
  if (!(field.slug in row)) {
    return (
      <div className="flex flex-col gap-0.5">
        <span className="text-xs font-medium text-muted-foreground">
          <TruncatedText value={resolveFieldLabel(field)} />
        </span>
        <span className="text-muted-foreground text-sm">-</span>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col gap-0.5">
      {renderFieldCell({ field, row, tableSlug, variant: 'card' })}
    </div>
  )
}
