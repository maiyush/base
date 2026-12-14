import type { Table as TanstackTable } from '@tanstack/react-table'
import React from 'react'
import { createPortal } from 'react-dom'

import { DataTableColumnToggle } from '#/components/common/table'
import type { DataTableFeatures } from '#/lib/data-table-features'

import { useListShellContext } from './list-shell-context'

export type ListShellColumnToggleProps<TData extends object> = {
  readonly table: TanstackTable<DataTableFeatures, TData>
}

/**
 * The column picker, drawn in the list header.
 *
 * The grid knows which columns exist, but the button belongs to the action bar,
 * and the two are separate branches of the tree. The portal bridges that gap,
 * and the target node comes from context, so the grid does not need it as a prop.
 */
export function ListShellColumnToggle<TData extends object>({
  table,
}: ListShellColumnToggleProps<TData>): React.ReactNode {
  const { toolbarNode } = useListShellContext('ListShellColumnToggle')

  if (!toolbarNode) return null

  return createPortal(<DataTableColumnToggle table={table} />, toolbarNode)
}
