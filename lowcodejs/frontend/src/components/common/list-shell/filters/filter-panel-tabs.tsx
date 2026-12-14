import { FolderIcon, FunnelIcon } from '@phosphor-icons/react'
import type * as React from 'react'

import { ScrollArea } from '#/components/ui/scroll-area'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { m } from '#/paraglide/messages.js'

type FilterPanelTabsProps = {
  /** The folder tree (Documents layout). */
  readonly folders: React.ReactNode
  /** The usual filters panel, with its footer. */
  readonly filters: React.ReactNode
}

/**
 * The sidebar tabs when the listing has folders: "Pastas" (the navigation,
 * open by default) and "Filtros". Both mount only on the active tab, but the
 * filters state lives above them (`useFilterState`), so switching tabs does
 * not lose what was typed.
 */
export function FilterPanelTabs({
  folders,
  filters,
}: FilterPanelTabsProps): React.JSX.Element {
  return (
    <Tabs
      defaultValue="folders"
      className="min-h-0 flex-1 gap-0"
      data-testid="filter-panel-tabs"
    >
      <div className="shrink-0 border-b px-4 py-2">
        <TabsList className="w-full">
          <TabsTrigger value="folders">
            <FolderIcon />
            {m.kit_filter_panel_tabs_folders()}
          </TabsTrigger>
          <TabsTrigger value="filters">
            <FunnelIcon />
            {m.common_filters()}
          </TabsTrigger>
        </TabsList>
      </div>
      <TabsContent
        value="folders"
        className="flex min-h-0 flex-col"
      >
        <ScrollArea className="min-h-0 flex-1">{folders}</ScrollArea>
      </TabsContent>
      <TabsContent
        value="filters"
        className="flex min-h-0 flex-col"
      >
        {filters}
      </TabsContent>
    </Tabs>
  )
}
