import { FolderIcon, FunnelIcon } from '@phosphor-icons/react'
import * as React from 'react'

import type { FilterField } from '#/components/common/list-shell/list-shell-context'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { FieldGroup } from '#/components/ui/field'
import { ScrollArea } from '#/components/ui/scroll-area'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#/components/ui/sheet'
import { DESKTOP_BREAKPOINT, useIsBelow } from '#/hooks/use-mobile'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

import { useFilterState } from './filter-fields'
import { FilterPanelFields } from './filter-panel-fields'
import { FilterPanelTabs } from './filter-panel-tabs'

type FilterTriggerProps = {
  readonly activeFiltersCount: number
  /** `xl`+ only: toggles the side panel, which is layout and not a Sheet. */
  readonly onClick: () => void
  readonly isOpen: boolean
  readonly fields: ReadonlyArray<FilterField>
  /** Focused table; the `table.filters` slot uses it to apply the tableScope. */
  readonly table?: WorkspaceTableShowResponse
  /** The folders of the Documents layout: the Sheet gets the Pastas and Filtros tabs. */
  readonly folders?: React.ReactNode
}

/**
 * Below `xl` (phone and tablet) the trigger **is** the Sheet: the visible button is the `SheetTrigger`, and the
 * panel is uncontrolled; it opens and closes through the primitive, as the
 * sheet-pattern says. On desktop there is no Sheet at all; the panel is a `div` that animates the
 * width, and this button only toggles the persisted state `FilterSidebar` reads.
 *
 * That was the missing separation: a single `open`, shared between a Sheet and
 * a layout, forced the Sheet to be controlled.
 */
export function FilterTrigger({
  activeFiltersCount,
  onClick,
  isOpen,
  fields,
  table,
  folders,
}: FilterTriggerProps): React.JSX.Element {
  // Below `xl` the side panel plus the sidebar squeezed the table (186px
  // at 768px): there the filters open on top, in a Sheet.
  const isNarrow = useIsBelow(DESKTOP_BREAKPOINT)

  const label = (
    <React.Fragment>
      <FunnelIcon data-icon="inline-start" />
      <span>{m.common_filters()}</span>
      {activeFiltersCount > 0 && (
        <Badge
          variant="destructive"
          className="absolute -top-1 -right-1 size-4 p-0 text-meta flex items-center justify-center rounded-full"
        >
          {activeFiltersCount}
        </Badge>
      )}
    </React.Fragment>
  )

  if (isNarrow) {
    return (
      <Sheet>
        <SheetTrigger
          render={
            <Button
              data-slot="filter-trigger"
              data-testid="filter-trigger-btn"
              size="sm"
              className="relative shadow-none"
              variant="outline"
            />
          }
        >
          {label}
        </SheetTrigger>
        <SheetContent
          side="left"
          data-slot="filter-sidebar"
          data-testid="filter-sidebar"
          className="flex flex-col py-4 px-6 gap-5"
        >
          {/* Inner part mounted only when open: the state resets itself on close. */}
          <FilterSheetBody
            fields={fields}
            table={table}
            folders={folders}
          />
        </SheetContent>
      </Sheet>
    )
  }

  return (
    <Button
      data-slot="filter-trigger"
      data-testid="filter-trigger-btn"
      size="sm"
      className="relative shadow-none"
      variant="outline"
      aria-expanded={isOpen}
      onClick={onClick}
    >
      {label}
    </Button>
  )
}

function FilterSheetBody({
  fields,
  table,
  folders,
}: {
  readonly fields: ReadonlyArray<FilterField>
  readonly table?: WorkspaceTableShowResponse
  readonly folders?: React.ReactNode
}): React.JSX.Element {
  const filter = useFilterState(fields)
  const filters = (
    <FilterSheetFilters
      fields={fields}
      table={table}
      filter={filter}
    />
  )

  if (folders) {
    return (
      <React.Fragment>
        <SheetHeader className="px-0">
          <SheetTitle className="text-lg font-medium flex items-center gap-2">
            <FolderIcon className="size-4" />
            {m.kit_filter_sidebar_files_navigation()}
          </SheetTitle>
          <SheetDescription className="sr-only">
            {m.kit_filter_trigger_browse_folders_or_filter()}
          </SheetDescription>
        </SheetHeader>
        <FilterPanelTabs
          folders={folders}
          filters={filters}
        />
      </React.Fragment>
    )
  }

  return (
    <React.Fragment>
      <SheetHeader className="px-0">
        <SheetTitle className="text-lg font-medium flex items-center gap-2">
          <FunnelIcon className="size-4" />
          {m.common_filters()}
        </SheetTitle>
        <SheetDescription className="sr-only">
          {m.kit_filter_trigger_apply_filters_search_data()}
        </SheetDescription>
      </SheetHeader>
      {filters}
    </React.Fragment>
  )
}

/** The filter fields and their footer, alone or in the "Filtros" tab. */
function FilterSheetFilters({
  fields,
  table,
  filter,
}: {
  readonly fields: ReadonlyArray<FilterField>
  readonly table?: WorkspaceTableShowResponse
  readonly filter: ReturnType<typeof useFilterState>
}): React.JSX.Element {
  return (
    <React.Fragment>
      <ScrollArea className="-mx-6 min-h-0 flex-1">
        <FieldGroup className="gap-4 px-6">
          <FilterPanelFields
            fields={fields}
            filter={filter}
            table={table}
          />
        </FieldGroup>
      </ScrollArea>

      <SheetFooter className="flex-row w-full justify-end gap-4 px-0">
        <SheetClose
          render={
            <Button
              data-testid="filter-clear-btn"
              onClick={filter.handleClear}
              type="button"
              variant="ghost"
            />
          }
        >
          {m.common_clear()}
        </SheetClose>
        <SheetClose
          render={
            <Button
              data-testid="filter-submit-btn"
              onClick={filter.handleSubmit}
            />
          }
        >
          {m.kit_filter_trigger_search()}
        </SheetClose>
      </SheetFooter>
    </React.Fragment>
  )
}
