import {
  CompassIcon,
  MagnifyingGlassIcon,
  TableIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Link, linkOptions } from '@tanstack/react-router'
import * as React from 'react'

import { Button } from '#/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '#/components/ui/command'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#/components/ui/dialog'
import { Kbd, KbdGroup } from '#/components/ui/kbd'
import { Spinner } from '#/components/ui/spinner'
import { useDebouncedValue } from '#/hooks/use-debounced-value'
import { useMenuDynamic } from '#/hooks/use-menu-dynamic'
import { useShortcutModifier } from '#/hooks/use-mobile'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { tablesQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { createDialogHandle } from '#/lib/dialog-handle'
import { MENU_ITEM_TYPE } from '#/lib/entity'
import type { MenuGroupItem, MenuItem } from '#/lib/menu/menu-route'
import { m } from '#/paraglide/messages.js'

/** How many results each section shows. */
const MAX_RESULTS = 8

type SearchResult = {
  readonly id: string
  readonly title: string
  readonly hint: string
  readonly icon: React.ElementType
  readonly to: string
  readonly params?: Readonly<Record<string, string>>
}

type SearchSection = {
  readonly id: string
  readonly title: string
  readonly results: ReadonlyArray<SearchResult>
}

type NavEntry = {
  readonly title: string
  readonly path: string
  readonly url: string
  readonly icon?: React.ElementType
}

/** Search without accents and case: "configuracoes" finds the accented label. */
function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

/**
 * The navigable menu destinations, flattened: whatever has an internal `url` becomes an
 * entry, with the path to it (group > parent) as a hint. External links and
 * separators stay out: one opens another tab, the other leads nowhere.
 */
function flattenMenu(menu: ReadonlyArray<MenuGroupItem>): Array<NavEntry> {
  const entries: Array<NavEntry> = []

  function walk(
    items: ReadonlyArray<MenuItem>,
    trail: ReadonlyArray<string>,
  ): void {
    for (const item of items) {
      const isExternal = item.type === MENU_ITEM_TYPE.EXTERNAL
      if (item.url && !isExternal) {
        entries.push({
          title: item.title,
          path: trail.join(' › '),
          url: String(item.url).replace(/\/$/, '') || '/',
          icon: item.icon,
        })
      }
      if (item.items) walk(item.items, [...trail, item.title])
    }
  }

  for (const group of menu) walk(group.items, [group.title].filter(Boolean))

  // The same destination may show in two groups; the first occurrence stays.
  const seen = new Set<string>()
  return entries.filter((entry) => {
    if (seen.has(entry.url)) return false
    seen.add(entry.url)
    return true
  })
}

/**
 * The header global search: a button on every private screen that opens a
 * dialog to find tables (by name, in the API) and menu destinations. Ctrl+K
 * (⌘K on Mac) opens it from anywhere.
 *
 * It does not replace `InputSearch`: that one filters the screen listing through `?search`,
 * this one leads to another screen.
 */
export function GlobalSearch(): React.JSX.Element {
  // The shortcut opens through the handle and not by clicking the trigger:
  // `ref.click()` fails silently whenever the trigger is not wired yet
  // (`lib/dialog-handle.ts`). Lazy state, never module scope: one store per
  // request on the server.
  const [handle] = React.useState(createDialogHandle)
  const modifierKey = useShortcutModifier()

  React.useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      // An editor that uses the shortcut (Tiptap link) already consumed the event.
      if (event.defaultPrevented) return
      if (event.key.toLowerCase() !== 'k') return
      if (!(event.metaKey || event.ctrlKey)) return
      if (event.altKey || event.shiftKey) return
      event.preventDefault()
      handle.open(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return (): void => window.removeEventListener('keydown', onKeyDown)
  }, [handle])

  return (
    <Dialog handle={handle}>
      <DialogTrigger
        data-testid="global-search-trigger"
        aria-keyshortcuts="Control+K Meta+K"
        render={
          <Button
            variant="outline"
            className="text-muted-foreground h-8 gap-2 px-2 font-normal sm:w-48 sm:justify-start"
          />
        }
      >
        <MagnifyingGlassIcon data-icon="inline-start" />
        <span className="sr-only sm:not-sr-only">
          {m.layout_global_search_search()}
        </span>
        <KbdGroup
          data-icon="inline-end"
          aria-hidden="true"
          className="ml-auto hidden sm:inline-flex"
        >
          <Kbd>{modifierKey}</Kbd>
          <Kbd>K</Kbd>
        </KbdGroup>
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="gap-0 p-0 sm:max-w-lg"
        data-testid="global-search-dialog"
      >
        <GlobalSearchPanel />
      </DialogContent>
    </Dialog>
  )
}

/**
 * The dialog content. It only mounts when it opens, so the term and the active
 * item start from scratch on every opening with no effect at all.
 */
function GlobalSearchPanel(): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()
  const { menu } = useMenuDynamic()

  const [query, setQuery] = React.useState('')
  const term = useDebouncedValue(query.trim(), 250)

  const tables = useQuery(
    tablesQueryOptions({
      page: 1,
      perPage: MAX_RESULTS,
      search: term || undefined,
    }),
  )

  const navEntries = flattenMenu(menu)

  const needle = normalize(query.trim())
  const navResults: Array<SearchResult> = navEntries
    .filter(
      (entry) =>
        !needle ||
        normalize(entry.title).includes(needle) ||
        normalize(entry.path).includes(needle),
    )
    .slice(0, MAX_RESULTS)
    .map((entry) => ({
      id: `nav-${entry.url}`,
      title: entry.title,
      hint: entry.path || m.layout_global_search_navigation(),
      icon: entry.icon ?? CompassIcon,
      to: entry.url,
    }))

  const tableResults: Array<SearchResult> = (tables.data?.data ?? []).map(
    (table) => ({
      id: `table-${table._id}`,
      title: table.name,
      hint: m.layout_global_search_table(),
      icon: TableIcon,
      // Typed destination: the router encodes the slug in the path.
      ...linkOptions({ to: '/tables/$slug', params: { slug: table.slug } }),
    }),
  )

  const sections: Array<SearchSection> = [
    {
      id: 'navegacao',
      title: m.layout_global_search_navigation(),
      results: navResults,
    },
    {
      id: 'tabelas',
      title: m.layout_global_search_tables(),
      results: tableResults,
    },
  ].filter((section) => section.results.length > 0)

  const total = sections.reduce((sum, s) => sum + s.results.length, 0)
  const isSearchingTables = tables.isFetching && total === 0

  let status = m.layout_global_search_results_count({ count: total })
  if (isSearchingTables) status = m.layout_global_search_searching()

  return (
    <Command
      // The tables search is on the server and the menu one already comes filtered without
      // accents: the cmdk filter would only get in the way.
      shouldFilter={false}
      loop
      // Ctrl+K with the dialog open must not become "move up one item".
      vimBindings={false}
      label={m.layout_global_search_search_tables_screens_2()}
      className="rounded-none! bg-transparent p-0"
    >
      <DialogHeader className="sr-only">
        <DialogTitle>{m.layout_global_search_global_search()}</DialogTitle>
        <DialogDescription>
          {m.layout_global_search_look_tables_screens_system_use()}
        </DialogDescription>
      </DialogHeader>

      <div className="border-b p-1">
        <CommandInput
          data-testid="global-search-input"
          spellCheck={false}
          value={query}
          onValueChange={setQuery}
          placeholder={m.layout_global_search_search_tables_screens()}
        />
      </div>

      <p
        role="status"
        className="sr-only"
      >
        {status}
      </p>

      <CommandList
        aria-label={m.layout_global_search_search_results()}
        data-testid="global-search-results"
        className="max-h-80 p-1"
      >
        {isSearchingTables && (
          <div className="flex items-center justify-center p-6">
            <Spinner className="opacity-50" />
          </div>
        )}

        {!tables.isFetching && (
          <CommandEmpty>
            {m.layout_global_search_no_results_try_another_term({
              value: query.trim(),
            })}
          </CommandEmpty>
        )}

        {sections.map((section) => (
          <CommandGroup
            key={section.id}
            heading={section.title}
          >
            {section.results.map((result) => (
              <GlobalSearchItem
                key={result.id}
                result={result}
                onNavigate={close}
              />
            ))}
          </CommandGroup>
        ))}
      </CommandList>

      <DialogFooter className="text-muted-foreground m-0 flex-row items-center justify-between border-t px-3 py-2 text-xs sm:justify-between">
        <span
          aria-hidden="true"
          className="flex items-center gap-1"
        >
          <KbdGroup>
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd>
          </KbdGroup>
          {m.layout_global_search_navigate()} <Kbd>Enter</Kbd>{' '}
          {m.layout_global_search_open()}
        </span>
        {tables.isFetching && !isSearchingTables && (
          <Spinner className="ml-auto opacity-60" />
        )}
        <DialogClose
          render={
            <Button
              ref={closeRef}
              variant="ghost"
              size="sm"
              type="button"
            >
              {m.common_close()}
            </Button>
          }
        />
      </DialogFooter>
    </Command>
  )
}

/**
 * A result: the navigation is a real `Link` (Ctrl+click opens another
 * tab). Enter in cmdk fires `onSelect`, which clicks the link itself; the click
 * on the link stops at the item so it does not go back to `onSelect` and click again.
 */
function GlobalSearchItem({
  result,
  onNavigate,
}: {
  readonly result: SearchResult
  readonly onNavigate: () => void
}): React.JSX.Element {
  const linkRef = React.useRef<HTMLAnchorElement>(null)
  const Icon = result.icon
  return (
    <CommandItem
      value={result.id}
      data-testid="global-search-option"
      onSelect={() => linkRef.current?.click()}
      // The wrapper CheckIcon has no use here: the item is not "checked".
      className="[&>svg:last-child]:hidden"
    >
      <Link
        ref={linkRef}
        // Focus stays on the cmdk field; Tab does not enter the results.
        tabIndex={-1}
        to={result.to}
        params={result.params}
        onClick={(event) => {
          event.stopPropagation()
          onNavigate()
        }}
        className="flex min-w-0 flex-1 items-center gap-3"
      >
        <Icon
          aria-hidden="true"
          className="text-muted-foreground"
        />
        <span className="min-w-0 flex-1 truncate">{result.title}</span>
        <span className="text-muted-foreground max-w-40 shrink-0 truncate text-xs">
          {result.hint}
        </span>
      </Link>
    </CommandItem>
  )
}
