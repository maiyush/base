import { FolderIcon, FunnelIcon, XIcon } from '@phosphor-icons/react'
import * as React from 'react'

import type { FilterField } from '#/components/common/list-shell/list-shell-context'
import { Button } from '#/components/ui/button'
import { FieldGroup } from '#/components/ui/field'
import { ScrollArea } from '#/components/ui/scroll-area'
import { DESKTOP_BREAKPOINT, useIsBelow } from '#/hooks/use-mobile'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

import { useFilterState } from './filter-fields'
import { FilterPanelFields } from './filter-panel-fields'
import { FilterPanelTabs } from './filter-panel-tabs'

/**
 * The filters panel of the wide desktop (`xl`+). **It is not a Sheet**: it is layout, a `div` that
 * animates the width, and the `open` here is the persisted boolean
 * (`useFilterSidebar`), not the open state of a primitive.
 *
 * The narrow variant (below `xl`: phone and tablet) lives in
 * `FilterTrigger`, where the visible button is the
 * `SheetTrigger` and the Sheet is uncontrolled. While the two shared a single
 * `open`, the Sheet was forced to be controlled.
 *
 * sheet-pattern rule 11 still applies to both: value, page and sorting
 * live in the URL search params, not here.
 */
type FilterSidebarProps = {
  readonly fields: ReadonlyArray<FilterField>
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  /** Focused table; the `table.filters` slot uses it to apply the tableScope. */
  readonly table?: WorkspaceTableShowResponse
  /**
   * The folder tree of the Documents layout. With it the bar becomes two
   * tabs, "Pastas" and "Filtros".
   */
  readonly folders?: React.ReactNode
}

export function FilterSidebar({
  fields,
  open,
  onOpenChange,
  table,
  folders,
}: FilterSidebarProps): React.JSX.Element | null {
  // Below `xl` the side panel plus the sidebar squeezed the table (186px
  // at 768px): there the filters open on top, in a Sheet.
  const isNarrow = useIsBelow(DESKTOP_BREAKPOINT)

  const filter = useFilterState(fields)

  if (isNarrow) return null

  // The filters panel and its footer: alone in the bar, or in the "Filtros"
  // tab when the listing has folders.
  const filtersPanel = (
    <React.Fragment>
      <ScrollArea className="min-h-0 flex-1">
        <FieldGroup className="gap-3 px-4 py-3">
          <FilterPanelFields
            fields={fields}
            filter={filter}
            table={table}
          />
        </FieldGroup>
      </ScrollArea>

      <div className="shrink-0 flex justify-end gap-2 px-4 py-3 border-t">
        <Button
          data-testid="filter-clear-btn"
          onClick={filter.handleClear}
          type="button"
          size="sm"
          variant="ghost"
        >
          {m.common_clear()}
        </Button>
        <Button
          data-testid="filter-submit-btn"
          onClick={filter.handleSubmit}
          size="sm"
        >
          {m.kit_filter_sidebar_search()}
        </Button>
      </div>
    </React.Fragment>
  )

  let title = m.common_filters()
  let TitleIcon = FunnelIcon
  if (folders) {
    title = m.kit_filter_sidebar_files_navigation()
    TitleIcon = FolderIcon
  }

  return (
    <div
      data-slot="filter-sidebar"
      data-testid="filter-sidebar"
      data-open={open || undefined}
      className="shrink-0 transition-[width] duration-200 ease-linear overflow-hidden w-0 data-open:w-70 data-open:border-r"
    >
      <div className="w-70 h-full flex flex-col">
        <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <TitleIcon className="size-4" />
            {title}
          </h2>
          <Button
            aria-label={m.kit_filter_sidebar_close_filters()}
            data-testid="filter-close-btn"
            variant="ghost"
            size="icon-sm"
            onClick={() => onOpenChange(false)}
          >
            <XIcon />
          </Button>
        </div>

        {/*
          Only mounts the content with the panel open. `open` controls only the
          width (`w-70` vs `w-0`), so before the fields stayed mounted all the
          time and each relationship field fetched the target table on every
          table visit — with the panel closed, invisible. `useFilterState`
          sits above this return, so the filters state survives
          closing/opening.
        */}
        {open && folders && (
          <FilterPanelTabs
            folders={folders}
            filters={filtersPanel}
          />
        )}
        {open && !folders && filtersPanel}
        {!open && <div className="flex-1" />}
      </div>
    </div>
  )
}
