import { useTable } from '@tanstack/react-table'
import type {
  ColumnDef,
  ColumnPinningState,
  ColumnSizingState,
  ColumnVisibilityState,
  ReactTable,
  Row,
  RowSelectionState,
} from '@tanstack/react-table'
import React from 'react'

import type {
  DataTableFeatures,
  DataTableMeta,
} from '#/lib/data-table-features'
import { dataTableFeatures } from '#/lib/data-table-features'

import { usePersistedTableState } from './use-persisted-table-state'

type UseDataTableOptions<TData extends object> = {
  data: Array<TData>
  columns: Array<ColumnDef<DataTableFeatures, TData, unknown>>
  getRowId?: (row: TData) => string
  enableRowSelection?:
    boolean | ((row: Row<DataTableFeatures, TData>) => boolean)
  enableColumnResizing?: boolean
  initialColumnVisibility?: ColumnVisibilityState
  initialColumnPinning?: Partial<ColumnPinningState>
  initialColumnOrder?: Array<string>
  initialColumnSizing?: ColumnSizingState
  persistKey?: string
  meta?: DataTableMeta
}

export function useDataTable<TData extends object>({
  data,
  columns,
  getRowId,
  enableRowSelection = false,
  enableColumnResizing = false,
  initialColumnVisibility = {},
  initialColumnPinning = {},
  initialColumnOrder = [],
  initialColumnSizing = {},
  persistKey,
  meta,
}: UseDataTableOptions<TData>): ReactTable<DataTableFeatures, TData> {
  const [rowSelection, setRowSelection] = React.useState<RowSelectionState>({})
  // In v9 both ends are required (`start`/`end`, the logical positions
  // that replaced `left`/`right`); the caller passes only the one it uses.
  const [columnPinning, setColumnPinning] = React.useState<ColumnPinningState>(
    () => ({ start: [], end: [], ...initialColumnPinning }),
  )

  const {
    columnVisibility,
    setColumnVisibility,
    columnOrder,
    setColumnOrder,
    columnSizing,
    setColumnSizing,
  } = usePersistedTableState({
    persistKey,
    initialColumnVisibility,
    initialColumnOrder,
    initialColumnSizing,
  })

  // Sorting, filtering and pagination belong to the API (the URL), not the table: the
  // features are not even registered, and there is no `manual*` to declare.
  const table = useTable({
    features: dataTableFeatures,
    data,
    columns,
    getRowId,
    meta,
    state: {
      rowSelection,
      columnVisibility,
      columnPinning,
      columnOrder,
      columnSizing,
    },
    enableRowSelection,
    enableColumnResizing,
    onRowSelectionChange: setRowSelection,
    onColumnVisibilityChange: setColumnVisibility,
    onColumnPinningChange: setColumnPinning,
    onColumnOrderChange: setColumnOrder,
    onColumnSizingChange: setColumnSizing,
    columnResizeMode: 'onChange',
  })

  return table
}
