import type { Table as TanstackTable } from '@tanstack/react-table'
import React from 'react'

import type { DataTableFeatures } from '#/lib/data-table-features'

/** No props: keyboard navigation is off. */
type EmptyProps = { onKeyDown?: never; tabIndex?: never; role?: never }

type FocusedCell = {
  rowIndex: number
  colIndex: number
}

/** The target cell of each movement key, clamped to the grid. */
const MOVES: Record<
  string,
  (cell: FocusedCell, rowCount: number, colCount: number) => FocusedCell
> = {
  ArrowDown: (cell, rowCount) => ({
    rowIndex: Math.min(cell.rowIndex + 1, rowCount - 1),
    colIndex: cell.colIndex,
  }),
  ArrowUp: (cell) => ({
    rowIndex: Math.max(cell.rowIndex - 1, 0),
    colIndex: cell.colIndex,
  }),
  ArrowRight: (cell, _rowCount, colCount) => ({
    rowIndex: cell.rowIndex,
    colIndex: Math.min(cell.colIndex + 1, colCount - 1),
  }),
  ArrowLeft: (cell) => ({
    rowIndex: cell.rowIndex,
    colIndex: Math.max(cell.colIndex - 1, 0),
  }),
  Home: (cell) => ({ rowIndex: cell.rowIndex, colIndex: 0 }),
  End: (cell, _rowCount, colCount) => ({
    rowIndex: cell.rowIndex,
    colIndex: colCount - 1,
  }),
}

type UseTableKeyboardNavigationOptions<TData extends object> = {
  table: TanstackTable<DataTableFeatures, TData>
  enabled?: boolean
  onRowClick?: (row: TData) => void
}

export function useTableKeyboardNavigation<TData extends object>({
  table,
  enabled = false,
  onRowClick,
}: UseTableKeyboardNavigationOptions<TData>): {
  containerProps:
    | {
        onKeyDown: (e: React.KeyboardEvent) => void
        tabIndex: number
        role: 'grid'
      }
    | EmptyProps
  isCellFocused: (rowIndex: number, colIndex: number) => boolean
  focusedCell: FocusedCell | null
} {
  const [focusedCell, setFocusedCell] = React.useState<FocusedCell | null>(null)

  const handleKeyDown = (e: React.KeyboardEvent): void => {
    if (!enabled) return
    // Grid focus is virtual: only the grid itself receives the keys. A key
    // coming from a control inside the row (the "Ações" button, a checkbox, a
    // field) belongs to it; Enter on "Ações" opened the record instead of the menu.
    if (e.target !== e.currentTarget) return

    const rows = table.getRowModel().rows
    const cols = table.getVisibleFlatColumns()
    if (rows.length === 0) return

    const current = focusedCell ?? { rowIndex: 0, colIndex: 0 }

    const move = MOVES[e.key]
    if (move) {
      e.preventDefault()
      setFocusedCell(move(current, rows.length, cols.length))
      return
    }

    if (e.key === 'Enter') {
      e.preventDefault()
      const row = rows[current.rowIndex]
      if (onRowClick && row) onRowClick(row.original)
      return
    }

    if (e.key === ' ') {
      e.preventDefault()
      rows[current.rowIndex]?.toggleSelected()
      return
    }

    if (e.key === 'Escape') setFocusedCell(null)
  }

  let containerProps:
    | { onKeyDown: typeof handleKeyDown; tabIndex: number; role: 'grid' }
    | EmptyProps = {}
  if (enabled) {
    containerProps = {
      onKeyDown: handleKeyDown,
      tabIndex: 0,
      role: 'grid',
    }
  }

  const isCellFocused = (rowIndex: number, colIndex: number): boolean => {
    if (!focusedCell) return false
    return (
      focusedCell.rowIndex === rowIndex && focusedCell.colIndex === colIndex
    )
  }

  return { containerProps, isCellFocused, focusedCell }
}
