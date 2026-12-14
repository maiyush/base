import { useSearch } from '@tanstack/react-router'
import React from 'react'

import { useRequiredContext } from '#/hooks/use-required-context'
import type {
  Category,
  FieldConfigurationRelationship,
  Merge,
  WorkspaceFieldDropdownResponse,
  WorkspaceFieldShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

/** A field the filter bar offers: a table field or a system list column. */
export type FilterField = Merge<
  Pick<
    WorkspaceFieldShowResponse,
    'slug' | 'name' | 'label' | 'type' | 'multiple'
  >,
  {
    dropdown?: Array<WorkspaceFieldDropdownResponse>
    category?: Array<Category>
    relationship?: FieldConfigurationRelationship | null
    /**
     * `false` removes the "Vazio" option: a system list filter (Logs, users,
     * menus) always has a value, and `actions=__empty__` only emptied the list
     * (audit 2026-10-26). Absent, the table field filter has it.
     */
    emptyFilter?: false
  }
>

export type ListShellContextValue = {
  /**
   * Where the grid injects the buttons that depend on row selection.
   *
   * The grid lives in the content and the header is its sibling in the tree, so
   * the path is a portal: the header publishes the node here and the grid
   * renders inside it.
   */
  readonly toolbarNode: HTMLDivElement | null
  readonly setToolbarNode: (node: HTMLDivElement | null) => void
  /** The filterable fields, shared by the trigger and the sidebar. */
  readonly fields: ReadonlyArray<FilterField>
  /**
   * The table in focus, when the list is of rows.
   *
   * It lives in context and not in a prop because the trigger and the sidebar are
   * sibling branches of the tree and both pass it to the `table.filters` slot,
   * which uses it to apply the tableScope.
   */
  readonly table?: WorkspaceTableShowResponse
  readonly activeFiltersCount: number
  readonly filterOpen: boolean
  readonly onFilterOpenChange: (open: boolean) => void
  /** The folders of the Documents layout: the filters bar gets the "Pastas" tab. */
  readonly folders?: React.ReactNode
  /** Below `md` the whole page scrolls, not only the grid. */
  readonly mobilePageScroll: boolean
}

export const ListShellContext =
  React.createContext<ListShellContextValue | null>(null)

export function useListShellContext(consumer: string): ListShellContextValue {
  return useRequiredContext(ListShellContext, consumer, 'ListShell')
}

/**
 * The list is in the trash (`?trashed=true`). Read from the URL, like
 * `TrashButton`: the header and the grid show the same state without each
 * screen passing it down.
 */
export function useTrashedView(): boolean {
  const search = useSearch({ strict: false })
  return search.trashed === true
}
