import React, { useImperativeHandle, useState } from 'react'

import { Avatar, AvatarFallback } from '#/components/ui/avatar'
import { Button } from '#/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandList,
} from '#/components/ui/command'
import { Spinner } from '#/components/ui/spinner'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

export type MentionItem = {
  readonly id: string
  readonly label: string
  readonly email?: string
}

export type MentionPage = {
  readonly items: Array<MentionItem>
  readonly hasMore: boolean
}

export type ResolveMentionPage = (
  query: string,
  page: number,
) => Promise<MentionPage>

export type MentionListHandle = {
  readonly onKeyDown: (event: KeyboardEvent) => boolean
}

type MentionListProps = {
  readonly items: Array<MentionItem>
  readonly query: string
  readonly hasMore: boolean
  readonly resolvePage: ResolveMentionPage
  readonly command: (item: MentionItem) => void
}

function getInitials(label: string): string {
  const trimmed = label.trim()
  if (!trimmed) return '?'
  const parts = trimmed.split(/\s+/).filter(Boolean)
  const [first] = parts
  const last = parts.at(-1)
  if (first === undefined || last === undefined)
    return trimmed.charAt(0).toUpperCase()
  if (parts.length === 1) return first.charAt(0).toUpperCase()
  return (first.charAt(0) + last.charAt(0)).toUpperCase()
}

/** React 19: `ref` is a prop, so the Tiptap renderer hands the handle in directly. */
export function MentionList({
  ref,
  items,
  query,
  hasMore: initialHasMore,
  resolvePage,
  command,
}: Merge<
  MentionListProps,
  { readonly ref?: React.Ref<MentionListHandle> }
>): React.JSX.Element {
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [allItems, setAllItems] = useState<Array<MentionItem>>(items)
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(initialHasMore)
  const [isLoadingMore, setIsLoadingMore] = useState(false)

  // A new Tiptap query restarts the list. In render, not in an effect: the
  // effect painted a frame with the suggestions of the previous query.
  const [seen, setSeen] = useState({ query, items, initialHasMore })
  if (
    seen.query !== query ||
    seen.items !== items ||
    seen.initialHasMore !== initialHasMore
  ) {
    setSeen({ query, items, initialHasMore })
    setAllItems(items)
    setPage(1)
    setHasMore(initialHasMore)
    setSelectedIndex(0)
    setIsLoadingMore(false)
  }

  const selectItem = (index: number): boolean => {
    const item = allItems[index]
    if (!item) return false
    command(item)
    return true
  }

  const handleLoadMore = async (): Promise<void> => {
    if (isLoadingMore) return
    setIsLoadingMore(true)
    const nextPage = page + 1
    const result = await resolvePage(query, nextPage)
    setAllItems((prev): Array<MentionItem> => [...prev, ...result.items])
    setPage(nextPage)
    setHasMore(result.hasMore)
    setIsLoadingMore(false)
  }

  useImperativeHandle(ref, (): MentionListHandle => ({
    onKeyDown: (event: KeyboardEvent): boolean => {
      if (event.key === 'ArrowUp') {
        setSelectedIndex(
          (current): number =>
            (current + allItems.length - 1) % Math.max(allItems.length, 1),
        )
        return true
      }
      if (event.key === 'ArrowDown') {
        setSelectedIndex(
          (current): number => (current + 1) % Math.max(allItems.length, 1),
        )
        return true
      }
      if (event.key === 'Enter') {
        return selectItem(selectedIndex)
      }
      return false
    },
  }))

  // The keyboard does not reach cmdk (focus stays in the editor): Tiptap forwards
  // the keys through `onKeyDown` above, and the active item comes in here as a
  // controlled `value`. cmdk only handles the semantics (listbox/option) and hover.
  return (
    <Command
      shouldFilter={false}
      value={allItems[selectedIndex]?.id ?? ''}
      onValueChange={(id): void => {
        const index = allItems.findIndex((item) => item.id === id)
        if (index >= 0) setSelectedIndex(index)
      }}
      label={m.editor_mention_list_mention_suggestions()}
      data-slot="mention-list"
      data-testid="mention-list"
      className="w-72 rounded-md! border shadow-md"
    >
      {/* No height cap: the active item comes from Tiptap and cmdk only scrolls
          the list on its own navigation, so a scroll here would hide the active one. */}
      <CommandList className="max-h-none">
        <CommandEmpty
          data-testid="mention-list-empty"
          className="px-2 py-1.5 text-left text-xs text-muted-foreground"
        >
          {m.editor_mention_list_no_user_found_try_another()}
        </CommandEmpty>
        <CommandGroup className="p-0">
          {allItems.map((item, index) => (
            <CommandItem
              key={item.id}
              value={item.id}
              data-testid="mention-list-item"
              // Focus stays in the editor: the click must not steal it, and the
              // choice happens on mousedown (click never arrives).
              onMouseDown={(event): void => {
                event.preventDefault()
                selectItem(index)
              }}
              className="cursor-pointer [&>svg:last-child]:hidden"
            >
              <Avatar className="size-6">
                <AvatarFallback className="text-meta">
                  {getInitials(item.label)}
                </AvatarFallback>
              </Avatar>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{item.label}</span>
                {item.email && (
                  <span className="truncate text-xs text-muted-foreground">
                    {item.email}
                  </span>
                )}
              </span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
      {hasMore && (
        <Button
          type="button"
          variant="ghost"
          size="xs"
          data-testid="mention-list-load-more"
          disabled={isLoadingMore}
          onMouseDown={(event): void => {
            event.preventDefault()
            void handleLoadMore()
          }}
          className="w-full text-muted-foreground hover:bg-accent hover:text-accent-foreground"
        >
          {isLoadingMore && <Spinner data-icon="inline-start" />}
          {m.editor_mention_list_load_more()}
        </Button>
      )}
    </Command>
  )
}
