import { useLocation } from '@tanstack/react-router'
import React from 'react'

import type { FilterField } from '#/components/common/list-shell/list-shell-context'
import { PageShell } from '#/components/common/page-shell'
import { useFilterSidebar } from '#/hooks/use-persisted-toggle'
import { cn } from '#/lib/cn'
import type {
  Merge,
  RowRawFilters,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { getActiveFiltersCount } from './filters'
import type { ListShellContextValue } from './list-shell-context'
import { ListShellContext } from './list-shell-context'

export type ListShellProps = Merge<
  React.ComponentProps<typeof PageShell>,
  {
    readonly fields: ReadonlyArray<FilterField>
    /** The route search params, to count the active filters. */
    readonly search: RowRawFilters
    /** The table in focus, when the list is of rows. */
    readonly table?: WorkspaceTableShowResponse
    /**
     * Below `md`, the whole page scrolls (default). On mobile the header with the
     * wrapped actions and the pagination footer ate the height, and the card list
     * scrolled in a ~280px box with half a screen left over. A view that needs a
     * fixed height to draw (kanban, calendar, document, forum, gantt) passes
     * `false`.
     */
    readonly mobilePageScroll?: boolean
    /**
     * The folder tree (Documents layout). With it the filters bar becomes
     * "Navegação de Arquivos", with the "Pastas" and "Filtros" tabs, and shows
     * even without a filterable field.
     */
    readonly folders?: React.ReactNode
  }
>

export function ListShell({
  fields,
  search,
  table,
  mobilePageScroll = true,
  folders,
  children,
  className,
  ...props
}: ListShellProps): React.JSX.Element {
  const [toolbarNode, setToolbarNode] = React.useState<HTMLDivElement | null>(
    null,
  )

  // The list path is the preference key: each list remembers its own.
  const listKey = useLocation({ select: (location) => location.pathname })
  const { open: filterOpen, onOpenChange: onFilterOpenChange } =
    // The Documents layout opens the bar until the person chooses: closed, it
    // hid the folders, the main path of the screen.
    useFilterSidebar(listKey, folders !== undefined)

  const activeFiltersCount = getActiveFiltersCount(fields, search)

  // Without `useMemo` the value is new on every list render, and every part
  // re-renders along with the grid.
  const value: ListShellContextValue = {
    toolbarNode,
    setToolbarNode,
    fields,
    table,
    activeFiltersCount,
    filterOpen,
    onFilterOpenChange,
    mobilePageScroll,
    folders,
  }

  return (
    <ListShellContext.Provider value={value}>
      <PageShell
        className={cn(
          // Below `md` the layout's `SidebarInset` becomes the scroller.
          mobilePageScroll && 'max-md:h-auto max-md:overflow-visible',
          className,
        )}
        {...props}
      >
        {children}
      </PageShell>
    </ListShellContext.Provider>
  )
}
