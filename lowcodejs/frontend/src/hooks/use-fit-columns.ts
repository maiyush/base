import type { ColumnVisibilityState, ReactTable } from '@tanstack/react-table'
import React from 'react'

import type { DataTableFeatures } from '#/lib/data-table-features'

import { hasStoredColumnVisibility } from './use-persisted-table-state'

/**
 * First visit to a table: shows only the columns that fit the container's width,
 * so the headers do not overlap on the first screen (no scroll). The rest stays
 * reachable through "Colunas". Once the user has stored a column choice, it wins.
 */
export function useFitColumns<TData extends object>({
  table,
  persistKey,
  containerRef,
}: {
  table: ReactTable<DataTableFeatures, TData>
  persistKey: string
  containerRef: React.RefObject<HTMLElement | null>
}): void {
  const fittedKey = React.useRef<string | null>(null)
  const columns = table.getAllLeafColumns()
  const signature = columns.map((column) => column.id).join('|')

  React.useEffect(() => {
    if (fittedKey.current === persistKey) return
    if (columns.length === 0) return
    const width = containerRef.current?.clientWidth ?? 0
    // No layout (SSR, jsdom): nothing to fit against, try again on the next change.
    if (width <= 0) return

    fittedKey.current = persistKey
    if (hasStoredColumnVisibility(persistKey)) return

    // Pinned columns (select, actions) are always there: they take their width first.
    let used = 0
    for (const column of columns) {
      if (column.getIsPinned()) used += column.getSize()
    }

    const next: ColumnVisibilityState = {}
    let shown = 0
    for (const column of columns) {
      if (column.getIsPinned() || !column.getCanHide()) continue
      used += column.getSize()
      // Always keeps the first field, even on a very narrow container.
      if (used > width && shown > 0) {
        next[column.id] = false
        continue
      }
      shown += 1
    }
    if (Object.keys(next).length > 0) table.setColumnVisibility(next)
    // `columns` is read through `signature`: a new table (other fields) refits.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `columns` enters through `signature`
  }, [persistKey, signature])
}
