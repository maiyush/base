import type {
  ColumnOrderState,
  ColumnSizingState,
  ColumnVisibilityState,
} from '@tanstack/react-table'
import React from 'react'

import { readStoredJson, storeKey, writeStoredJson } from '#/lib/local-store'
import { isRecord, isRecordOf, isScalarList } from '#/lib/payload-guard'

type PersistedTableState = {
  columnVisibility?: ColumnVisibilityState
  columnOrder?: ColumnOrderState
  columnSizing?: ColumnSizingState
}

/** What is stored has the state shape: key by key, if present. */
function isPersistedTableState(value: unknown): value is PersistedTableState {
  if (!isRecord(value)) return false
  const { columnVisibility, columnOrder, columnSizing } = value
  return (
    (columnVisibility === undefined ||
      isRecordOf(columnVisibility, 'boolean')) &&
    (columnSizing === undefined || isRecordOf(columnSizing, 'number')) &&
    (columnOrder === undefined || isScalarList(columnOrder, 'string'))
  )
}

function loadState(key: string): PersistedTableState {
  return readStoredJson(storeKey('table-state', key), {}, isPersistedTableState)
}

function saveState(key: string, state: PersistedTableState): void {
  writeStoredJson(storeKey('table-state', key), state)
}

/** Whether the user already has a stored column choice for this table. */
export function hasStoredColumnVisibility(key: string): boolean {
  return Object.keys(loadState(key).columnVisibility ?? {}).length > 0
}

type UsePersistedTableStateOptions = {
  persistKey?: string
  initialColumnVisibility?: ColumnVisibilityState
  initialColumnOrder?: ColumnOrderState
  initialColumnSizing?: ColumnSizingState
}

export function usePersistedTableState({
  persistKey,
  initialColumnVisibility = {},
  initialColumnOrder = [],
  initialColumnSizing = {},
}: UsePersistedTableStateOptions): {
  columnVisibility: ColumnVisibilityState
  setColumnVisibility: React.Dispatch<
    React.SetStateAction<ColumnVisibilityState>
  >
  columnOrder: ColumnOrderState
  setColumnOrder: React.Dispatch<React.SetStateAction<ColumnOrderState>>
  columnSizing: ColumnSizingState
  setColumnSizing: React.Dispatch<React.SetStateAction<ColumnSizingState>>
} {
  // The stored value at the key over the caller's initial values.
  function resolveState(key: string | undefined): {
    columnVisibility: ColumnVisibilityState
    columnOrder: ColumnOrderState
    columnSizing: ColumnSizingState
  } {
    let saved: PersistedTableState = {}
    if (key) saved = loadState(key)
    let columnOrder = initialColumnOrder
    if (saved.columnOrder?.length) columnOrder = saved.columnOrder
    return {
      columnVisibility: {
        ...initialColumnVisibility,
        ...(saved.columnVisibility ?? {}),
      },
      columnOrder,
      columnSizing: { ...initialColumnSizing, ...(saved.columnSizing ?? {}) },
    }
  }

  // `loadState` does `localStorage.getItem` + `JSON.parse`: the `useState`
  // initializer runs only once, not on every render of every table.
  const [initial] = React.useState(() => resolveState(persistKey))
  const [columnVisibility, setColumnVisibility] =
    React.useState<ColumnVisibilityState>(initial.columnVisibility)
  const [columnOrder, setColumnOrder] = React.useState<ColumnOrderState>(
    initial.columnOrder,
  )
  const [columnSizing, setColumnSizing] = React.useState<ColumnSizingState>(
    initial.columnSizing,
  )

  // Whose state is at hand. Navigating from table A to B reuses the
  // component: the state stayed A's, and the effect below wrote it to
  // B's key as soon as the key changed; A's columns overwrote B's.
  // When the key changes, the state is reread from the new key still in this render
  // (react.dev: "adjusting some state when a prop changes"), and only state that
  // belongs to the current key is written.
  const [stateKey, setStateKey] = React.useState(persistKey)
  if (stateKey !== persistKey) {
    setStateKey(persistKey)
    const next = resolveState(persistKey)
    setColumnVisibility(next.columnVisibility)
    setColumnOrder(next.columnOrder)
    setColumnSizing(next.columnSizing)
  }

  const debounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  React.useEffect(() => {
    if (!persistKey) return
    if (stateKey !== persistKey) return

    const save = (): void => {
      saveState(persistKey, { columnVisibility, columnOrder, columnSizing })
    }
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null
      save()
    }, 300)

    // The debounce holds the width drag; an F5 (or closing the tab) within
    // the 300 ms lost the change; the hidden column came back (CMP-14).
    // When leaving the page, whatever is pending is written right away.
    const flush = (): void => {
      if (!debounceRef.current) return
      clearTimeout(debounceRef.current)
      debounceRef.current = null
      save()
    }
    window.addEventListener('pagehide', flush)

    return (): void => {
      window.removeEventListener('pagehide', flush)
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [persistKey, stateKey, columnVisibility, columnOrder, columnSizing])

  return {
    columnVisibility,
    setColumnVisibility,
    columnOrder,
    setColumnOrder,
    columnSizing,
    setColumnSizing,
  }
}
