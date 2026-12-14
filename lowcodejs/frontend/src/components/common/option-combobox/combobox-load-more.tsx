import { cva } from 'class-variance-authority'
import type { VariantProps } from 'class-variance-authority'
import * as React from 'react'

import { Button } from '#/components/ui/button'
import {
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
} from '#/components/ui/combobox'
import { Spinner } from '#/components/ui/spinner'
import { canObserveIntersection } from '#/lib/browser-support'
import { m } from '#/paraglide/messages.js'
import type { Merge, WorkspaceRowShowResponse } from '@lowcodejs/shared'

type ComboboxLoadMoreProps = {
  readonly hasNextPage: boolean
  readonly isFetchingNextPage: boolean
  readonly onLoadMore: () => void
}

export function ComboboxLoadMore({
  hasNextPage,
  isFetchingNextPage,
  onLoadMore,
}: ComboboxLoadMoreProps): React.ReactNode {
  // The next page arrives by itself when the end of the list shows up: the
  // button alone stayed hidden below the scroll, and whoever did not find it
  // only saw the first 10 options (the older ones only through search).
  const sentinelRef = React.useRef<HTMLDivElement | null>(null)
  const loadMoreRef = React.useRef(onLoadMore)
  // The latest value, written after the render commits: the React Compiler
  // rejects a ref written during render (react.dev/reference/eslint-plugin-react-hooks/lints/refs).
  React.useLayoutEffect(() => {
    loadMoreRef.current = onLoadMore
  })

  React.useEffect((): (() => void) | undefined => {
    const node = sentinelRef.current
    if (!node || !hasNextPage || isFetchingNextPage) return undefined
    if (!canObserveIntersection()) return undefined
    // One shot per page: the observer fired again before the render that turns
    // `isFetchingNextPage` on, and a repeated `fetchNextPage` cancels and asks
    // the same page again (`cancelRefetch` defaults to true): the next page went
    // out twice (TBL-05, WS-04b). The effect observes again once it arrives
    // (_doc-lib/tanstack-query.md#guides/infinite-queries).
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      observer.disconnect()
      loadMoreRef.current()
    })
    observer.observe(node)
    return (): void => observer.disconnect()
  }, [hasNextPage, isFetchingNextPage])

  if (!hasNextPage) return null

  return (
    <div
      ref={sentinelRef}
      className="border-t p-1"
    >
      <Button
        variant="ghost"
        size="sm"
        className="w-full"
        // Without this the click took focus off the input and the popup closed
        // before the page arrived.
        onMouseDown={(event) => event.preventDefault()}
        onClick={onLoadMore}
        disabled={isFetchingNextPage}
      >
        {isFetchingNextPage && (
          <React.Fragment>
            <Spinner
              aria-hidden
              data-icon="inline-start"
            />
            {m.common_loading()}
          </React.Fragment>
        )}
        {!isFetchingNextPage && m.kit_combobox_load_more_load_more()}
      </Button>
    </div>
  )
}

const hiddenChipsCountVariants = cva('text-muted-foreground', {
  variants: {
    size: { xs: 'text-xs', sm: 'text-sm' },
  },
  defaultVariants: { size: 'xs' },
})

type HiddenChipsCountProps = Merge<
  VariantProps<typeof hiddenChipsCountVariants>,
  { readonly count: number }
>

/**
 * The "+N" for the chips that `splitVisibleChips` hid; nothing when there are
 * none. The relationship field uses `size="sm"`, in the combobox body text.
 */
export function HiddenChipsCount({
  count,
  size,
}: HiddenChipsCountProps): React.ReactNode {
  if (count <= 0) return null
  return <span className={hiddenChipsCountVariants({ size })}>+{count}</span>
}

/** The loading state inside `ComboboxContent`, before the first page. */
export function ComboboxPending(): React.JSX.Element {
  return (
    <div className="flex items-center justify-center p-3">
      <Spinner className="opacity-50" />
    </div>
  )
}

/**
 * The core of the records `ComboboxContent`: empty, loading, the records and
 * the "more". The same in the RELATIONSHIP field (default and cascading) and
 * in the relationship filter of the lists.
 */
export function RowLookupOptions({
  isLoading,
  getLabel,
  hasNextPage,
  isFetchingNextPage,
  onLoadMore,
}: Merge<
  React.ComponentProps<typeof ComboboxLoadMore>,
  {
    readonly isLoading: boolean
    readonly getLabel: (row: WorkspaceRowShowResponse) => string
  }
>): React.JSX.Element {
  return (
    <React.Fragment>
      <ComboboxEmpty>
        {m.kit_combobox_load_more_no_results_found_try_another()}
      </ComboboxEmpty>
      {isLoading && <ComboboxPending />}
      {!isLoading && (
        <React.Fragment>
          <ComboboxList>
            {(row: WorkspaceRowShowResponse): React.ReactNode => (
              <ComboboxItem
                key={row._id}
                value={row}
              >
                {getLabel(row)}
              </ComboboxItem>
            )}
          </ComboboxList>
          <ComboboxLoadMore
            hasNextPage={hasNextPage}
            isFetchingNextPage={isFetchingNextPage}
            onLoadMore={onLoadMore}
          />
        </React.Fragment>
      )}
    </React.Fragment>
  )
}
