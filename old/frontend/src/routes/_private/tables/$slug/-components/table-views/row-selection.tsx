import React from 'react'

import { Checkbox } from '#/components/ui/checkbox'
import { rowTitle } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

export type RowSelectionContextValue = {
  readonly selectedIds: Array<string>
  readonly count: number
  readonly isSelected: (id: string) => boolean
  readonly toggle: (id: string) => void
  readonly selectMany: (ids: ReadonlyArray<string>) => void
  readonly deselectMany: (ids: ReadonlyArray<string>) => void
  readonly clear: () => void
}

const RowSelectionContext =
  React.createContext<RowSelectionContextValue | null>(null)

type RowSelectionProviderProps = {
  /**
   * When it changes, the selection is reset. Use it to clear when switching table,
   * page, view mode or trash.
   */
  readonly resetKey?: string
  readonly children: React.ReactNode
}

export function RowSelectionProvider({
  resetKey,
  children,
}: RowSelectionProviderProps): React.JSX.Element {
  const [selected, setSelected] = React.useState<Set<string>>(() => new Set())

  const [seenResetKey, setSeenResetKey] = React.useState(resetKey)
  if (seenResetKey !== resetKey) {
    setSeenResetKey(resetKey)
    setSelected(new Set())
  }

  const selectedIds = Array.from(selected)
  const value: RowSelectionContextValue = {
    selectedIds,
    count: selectedIds.length,
    isSelected: (id: string): boolean => selected.has(id),
    toggle: (id: string): void =>
      setSelected((prev) => {
        const next = new Set(prev)
        if (next.has(id)) next.delete(id)
        else next.add(id)
        return next
      }),
    selectMany: (ids: ReadonlyArray<string>): void =>
      setSelected((prev) => {
        const next = new Set(prev)
        ids.forEach((id) => next.add(id))
        return next
      }),
    deselectMany: (ids: ReadonlyArray<string>): void =>
      setSelected((prev) => {
        const next = new Set(prev)
        ids.forEach((id) => next.delete(id))
        return next
      }),
    clear: (): void => setSelected(new Set()),
  }

  return (
    <RowSelectionContext.Provider value={value}>
      {children}
    </RowSelectionContext.Provider>
  )
}

/**
 * Returns the selection context or null when used outside the provider
 * (e.g. views that do not support bulk selection).
 */
export function useRowSelection(): RowSelectionContextValue | null {
  return React.use(RowSelectionContext)
}

/**
 * "Selecionar registro <title>", or the position when the title is empty. The
 * checkbox name of each view (list, grid, card, mosaic): without it the
 * page checkboxes were all "Selecionar registro", indistinguishable.
 */
export function selectRowLabel(
  table: WorkspaceTableShowResponse | undefined,
  row: WorkspaceRowShowResponse,
  index: number,
): string {
  const title = table && rowTitle(table, row)
  if (title) return m.views_select_record_named({ title })
  return m.views_select_row_position({ position: index + 1 })
}

/**
 * Selection checkbox of a row/card. Subscribes to the context and re-renders
 * by itself, without rebuilding columns/cards on every toggle.
 */
export function RowSelectCheckbox({
  id,
  label,
  className,
}: {
  readonly id: string
  readonly label?: string
  readonly className?: string
}): React.JSX.Element | null {
  const selection = useRowSelection()
  if (!selection) return null

  return (
    <Checkbox
      checked={selection.isSelected(id)}
      onCheckedChange={() => selection.toggle(id)}
      aria-label={label ?? m.views_row_selection_select_record()}
      className={className}
    />
  )
}

/**
 * "Select all" checkbox for a set of ids (usually the current
 * page). Indeterminate state when only part is selected.
 */
export function RowSelectAllCheckbox({
  ids,
  label,
}: {
  readonly ids: ReadonlyArray<string>
  readonly label?: string
}): React.JSX.Element | null {
  const selection = useRowSelection()
  if (!selection) return null

  const allSelected =
    ids.length > 0 && ids.every((id) => selection.isSelected(id))
  const someSelected = ids.some((id) => selection.isSelected(id))
  return (
    <Checkbox
      checked={allSelected}
      indeterminate={someSelected && !allSelected}
      onCheckedChange={(value) => {
        if (value) selection.selectMany(ids)
        else selection.deselectMany(ids)
      }}
      aria-label={label ?? m.views_row_selection_select_all()}
    />
  )
}
