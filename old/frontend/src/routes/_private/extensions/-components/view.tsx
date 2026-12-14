import {
  ListIcon,
  MagnifyingGlassIcon,
  SquaresFourIcon,
  XIcon,
} from '@phosphor-icons/react'
import { useSuspenseQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import React from 'react'

import {
  PageHeader,
  PageHeaderTitle,
  PageShell,
  PageShellContent,
  PageShellHeader,
} from '#/components/common/page-shell'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '#/components/ui/empty'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '#/components/ui/input-group'
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import { useRequestedTarget } from '#/hooks/use-open-on-request'
import { usePlaneAccess } from '#/hooks/use-plane-access'
import { extensionsQueryOptions } from '#/integrations/tanstack-query/queries/extension'
import { createDialogHandle } from '#/lib/dialog-handle'
import type { DialogHandle } from '#/lib/dialog-handle'
import { AREA_CAPABILITY, EXTENSION_TYPE } from '#/lib/entity'
import { EXTENSION_TYPE_LABEL } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'
import type { AdministratorExtensionShowResponse } from '@lowcodejs/shared'

import { ExtensionCard } from './extension-card'
import { ExtensionTableRow } from './extension-table-row'
import { RowAccessConfigSheet } from './row-access'
import { TableScopeSheet } from './table-scope-sheet'

const route = getRouteApi('/_private/extensions/')

function groupByPackage(
  extensions: ReadonlyArray<AdministratorExtensionShowResponse>,
): Array<{ pkg: string; items: Array<AdministratorExtensionShowResponse> }> {
  return Array.from(
    Map.groupBy(extensions, (extension) => extension.pkg),
    ([pkg, items]) => ({ pkg, items }),
  ).sort((a, b) => a.pkg.localeCompare(b.pkg))
}

type StatusFilter = 'all' | 'enabled' | 'disabled'

type TypeFilter = AdministratorExtensionShowResponse['type']

type ViewMode = 'gallery' | 'table'

const TYPE_FILTERS: ReadonlyArray<TypeFilter> = [
  EXTENSION_TYPE.PLUGIN,
  EXTENSION_TYPE.MODULE,
  EXTENSION_TYPE.TOOL,
]

const STATUS_FILTERS: ReadonlyArray<{
  readonly value: StatusFilter
  readonly label: string
}> = [
  {
    value: 'all',
    get label(): string {
      return m.extensions_filter_all()
    },
  },
  {
    value: 'enabled',
    get label(): string {
      return m.extensions_filter_enabled()
    },
  },
  {
    value: 'disabled',
    get label(): string {
      return m.extensions_filter_disabled()
    },
  },
]

function isTypeFilter(value: string): value is TypeFilter {
  return TYPE_FILTERS.some((type) => type === value)
}

function isStatusFilter(value: string | undefined): value is StatusFilter {
  return STATUS_FILTERS.some((option) => option.value === value)
}

export function ExtensionsView(): React.JSX.Element {
  const { data } = useSuspenseQuery(extensionsQueryOptions())

  // Configuring a plugin scope requires MANAGE_PLUGINS on the backend
  // (configure-table-scope). The /extensions route opens with MANAGE_TOOLS, so the
  // button only shows for whoever also has MANAGE_PLUGINS; avoids a 403 on save.
  const { can } = usePlaneAccess()
  const canConfigurePlugins = can(AREA_CAPABILITY.MANAGE_PLUGINS)

  // Both Sheets open on request (target + nonce), not on click: the
  // trigger lives on the extension card/row.
  const scope = useRequestedTarget<
    AdministratorExtensionShowResponse,
    DialogHandle
  >(createDialogHandle)
  const rowAccess = useRequestedTarget<
    { extension: AdministratorExtensionShowResponse; initialTableId?: string },
    DialogHandle
  >(createDialogHandle)

  // The filters live in the URL (the route `validateSearch`). The search has a local
  // draft: the URL keeps the trimmed term, and writing straight to it would eat the
  // space on every keystroke ("nome do" became "nomedo").
  const params = route.useSearch()
  const navigate = route.useNavigate()
  const typeFilter = (params.type ?? '').split(',').filter(isTypeFilter)
  const statusFilter: StatusFilter = params.status ?? 'all'
  const viewMode: ViewMode = params.view ?? 'gallery'

  const urlSearch = params.search ?? ''
  const [search, setSearchDraft] = React.useState(urlSearch)
  // Resyncs when the URL changes from outside (browser back, link). During
  // render, not in an effect: it is the "reset state during render" (frontend.md §2).
  const [seenSearch, setSeenSearch] = React.useState(urlSearch)
  if (seenSearch !== urlSearch) {
    setSeenSearch(urlSearch)
    if (urlSearch !== search.trim()) setSearchDraft(urlSearch)
  }

  function updateSearch(next: Partial<typeof params>): void {
    void navigate({
      search: (previous) => ({ ...previous, ...next }),
      replace: true,
    })
  }

  function setSearch(value: string): void {
    setSearchDraft(value)
    updateSearch({ search: value.trim() || undefined })
  }

  function setTypeFilter(value: Array<TypeFilter>): void {
    updateSearch({ type: value.join(',') || undefined })
  }

  function setStatusFilter(value: StatusFilter): void {
    let status: 'enabled' | 'disabled' | undefined
    if (value !== 'all') status = value
    updateSearch({ status })
  }

  function setViewMode(value: ViewMode): void {
    let view: ViewMode | undefined
    if (value !== 'gallery') view = value
    updateSearch({ view })
  }

  const term = search.trim().toLowerCase()
  const filtered = data.filter((extension) => {
    if (typeFilter.length > 0 && !typeFilter.includes(extension.type)) {
      return false
    }
    if (statusFilter === 'enabled' && !extension.enabled) return false
    if (statusFilter === 'disabled' && extension.enabled) return false
    if (term.length === 0) return true
    const haystack = [
      extension.name,
      extension.description ?? '',
      extension.pkg,
      extension.extensionId,
    ]
      .join(' ')
      .toLowerCase()
    return haystack.includes(term)
  })

  const groups = groupByPackage(filtered)

  const handleConfigureTableScope = scope.request
  const requestRowAccess = rowAccess.request
  const handleConfigureRowAccess = (
    extension: AdministratorExtensionShowResponse,
    initialTableId?: string,
  ): void => {
    requestRowAccess({ extension, initialTableId })
  }

  return (
    <PageShell data-testid="extensions-page">
      {/* `sm:flex-col`: the PageShellHeader base is `sm:flex-row`, and an
          unprefixed `flex-col` would not win from `sm` up. */}
      <PageShellHeader className="sm:flex-col sm:items-stretch sm:gap-3">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2">
            <PageHeader>
              <PageHeaderTitle>
                {m.extensions_view_extensions()}
              </PageHeaderTitle>
            </PageHeader>

            <Badge
              variant="outline"
              data-testid="extensions-count-badge"
            >
              {m.extensions_view_of({
                count: filtered.length,
                count2: data.length,
              })}
            </Badge>
          </div>

          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1 lg:w-96 lg:flex-none">
              <InputGroup>
                <InputGroupInput
                  data-testid="extensions-search-input"
                  aria-label={m.extensions_view_search_extensions()}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={m.extensions_view_search_name_description_package()}
                />
                <InputGroupAddon>
                  <MagnifyingGlassIcon />
                </InputGroupAddon>
                {search.length > 0 && (
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      variant="ghost"
                      size="icon-xs"
                      aria-label={m.extensions_view_clear_search()}
                      onClick={() => setSearch('')}
                      className="cursor-pointer"
                    >
                      <XIcon />
                    </InputGroupButton>
                  </InputGroupAddon>
                )}
              </InputGroup>
            </div>

            <DropdownMenu modal={false}>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 cursor-pointer shadow-none"
                  />
                }
              >
                {viewMode === 'gallery' && (
                  <SquaresFourIcon data-icon="inline-start" />
                )}
                {viewMode !== 'gallery' && (
                  <ListIcon data-icon="inline-start" />
                )}
                {m.extensions_view_display()}
              </DropdownMenuTrigger>
              <DropdownMenuContent
                className="max-w-xs"
                data-testid="extensions-view-mode"
              >
                <DropdownMenuRadioGroup value={viewMode}>
                  <DropdownMenuRadioItem
                    value="table"
                    className="cursor-pointer"
                    onClick={() => setViewMode('table')}
                    data-testid="extensions-view-table"
                  >
                    <ListIcon data-icon="inline-start" />
                    <span>{m.extensions_view_list()}</span>
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem
                    value="gallery"
                    className="cursor-pointer"
                    onClick={() => setViewMode('gallery')}
                    data-testid="extensions-view-gallery"
                  >
                    <SquaresFourIcon data-icon="inline-start" />
                    <span>{m.extensions_view_gallery()}</span>
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex items-center gap-2">
            <span
              id="extensions-type-filter-label"
              className="text-xs font-medium text-muted-foreground"
            >
              {m.common_type()}
            </span>
            <ToggleGroup
              multiple
              variant="outline"
              size="sm"
              aria-labelledby="extensions-type-filter-label"
              data-testid="extensions-type-filter"
              value={typeFilter}
              onValueChange={(value): void => {
                setTypeFilter(value.filter(isTypeFilter))
              }}
            >
              {TYPE_FILTERS.map((type) => (
                <ToggleGroupItem
                  key={type}
                  value={type}
                  data-testid={`extensions-type-${type.toLowerCase()}`}
                >
                  {EXTENSION_TYPE_LABEL[type]()}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          <div className="flex items-center gap-2">
            <span
              id="extensions-status-filter-label"
              className="text-xs font-medium text-muted-foreground"
            >
              {m.common_status()}
            </span>
            <ToggleGroup
              variant="outline"
              size="sm"
              aria-labelledby="extensions-status-filter-label"
              data-testid="extensions-status-filter"
              value={[statusFilter]}
              onValueChange={(value): void => {
                // Clicking the active one returns empty: the filter stays as it is.
                const [next] = value
                if (isStatusFilter(next)) setStatusFilter(next)
              }}
            >
              {STATUS_FILTERS.map((option) => (
                <ToggleGroupItem
                  key={option.value}
                  value={option.value}
                  data-testid={`extensions-status-${option.value}`}
                >
                  {option.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        </div>
      </PageShellHeader>

      <PageShellContent className="p-4">
        {data.length === 0 && (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>
                {m.extensions_view_no_extension_registered()}
              </EmptyTitle>
              <EmptyDescription>
                {m.extensions_view_add_manifests()}{' '}
                <code>backend/extensions/</code>{' '}
                {m.extensions_view_following_structure()}{' '}
                <code>{'<pacote>/<plugins|modules|tools>/<id>'}</code>
                {m.extensions_view_loader_scans_directory_boot_fills()}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}

        {data.length > 0 && filtered.length === 0 && (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{m.extensions_view_no_results()}</EmptyTitle>
              <EmptyDescription>
                {m.extensions_view_adjust_search_filters_find_extensions()}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}

        {viewMode === 'gallery' &&
          groups.map((group) => (
            <section
              key={group.pkg}
              className="mb-6"
            >
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                {group.pkg}
              </h2>
              <div className="grid gap-3 grid-cols-1 md:grid-cols-2 xl:grid-cols-3">
                {group.items.map((extension) => (
                  <ExtensionCard
                    key={extension._id}
                    extension={extension}
                    canConfigurePlugins={canConfigurePlugins}
                    onConfigureTableScope={handleConfigureTableScope}
                    onConfigureRowAccess={handleConfigureRowAccess}
                  />
                ))}
              </div>
            </section>
          ))}

        {viewMode === 'table' && filtered.length > 0 && (
          <div className="rounded-md border">
            <Table data-testid="extensions-table-view">
              <TableHeader>
                <TableRow>
                  <TableHead>{m.extensions_view_extension()}</TableHead>
                  <TableHead>{m.common_type()}</TableHead>
                  <TableHead>{m.extensions_view_package()}</TableHead>
                  <TableHead>{m.extensions_view_version()}</TableHead>
                  <TableHead>{m.extensions_view_author()}</TableHead>
                  <TableHead>{m.extensions_view_scope()}</TableHead>
                  <TableHead>{m.common_status()}</TableHead>
                  <TableHead className="text-right">
                    {m.common_actions()}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((extension) => (
                  <ExtensionTableRow
                    key={extension._id}
                    extension={extension}
                    canConfigurePlugins={canConfigurePlugins}
                    onConfigureTableScope={handleConfigureTableScope}
                    onConfigureRowAccess={handleConfigureRowAccess}
                  />
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </PageShellContent>

      <TableScopeSheet
        key={`scope-${scope.target?.nonce ?? 0}`}
        handle={scope.handle}
        extension={scope.target?.item ?? null}
      />

      <RowAccessConfigSheet
        key={`row-access-${rowAccess.target?.nonce ?? 0}`}
        handle={rowAccess.handle}
        extension={rowAccess.target?.item.extension ?? null}
        initialTableId={rowAccess.target?.item.initialTableId}
      />
    </PageShell>
  )
}
