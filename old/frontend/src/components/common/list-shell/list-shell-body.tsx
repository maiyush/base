import { TrashIcon } from '@phosphor-icons/react'
import React from 'react'

import { PageShellContent } from '#/components/common/page-shell'
import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { cn } from '#/lib/cn'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

import { FilterSidebar } from './filters'
import { useListShellContext, useTrashedView } from './list-shell-context'

export type ListShellBodyProps = Merge<
  React.ComponentProps<'div'>,
  {
    readonly children: React.ReactNode
    /**
     * A third panel to the right of the grid, on the same row; today only the
     * tables list has one (the chat).
     *
     * It comes as a slot and not as a loose part because it must stay **outside**
     * the scrolling content: inside it, it would scroll along with the grid.
     */
    readonly aside?: React.ReactNode
    /**
     * A layer **over** the grid, and only over it; today only the drop target of
     * the batch upload.
     *
     * It comes as a slot for the same reason as `aside`, inverted: the scrolling
     * content is `overflow-auto`, so an `absolute` placed *inside* it scrolls with
     * the rows and disappears as soon as the list is scrolled. Here it stays
     * anchored to the wrapper, which does not scroll.
     *
     * It does not cover the filter bar nor the `aside`: both are sibling columns.
     */
    readonly overlay?: React.ReactNode
    /**
     * Props of the **grid** wrapper, the same element that anchors the `overlay`.
     *
     * It exists because what is spread on the root (`...props`) also covers the
     * filter bar and the `aside`: an `onDrop` there accepted a file dropped on the
     * chat, with no visual feedback, since the overlay only covers the grid.
     */
    readonly contentProps?: React.ComponentProps<'div'>
  }
>

/**
 * The filter bar and the grid, side by side.
 *
 * Both live on the same flex row because the bar pushes the grid instead of
 * covering it; that is why the bar cannot be a sibling of the content.
 */
export function ListShellBody({
  children,
  aside,
  overlay,
  contentProps,
  className,
  ...props
}: ListShellBodyProps): React.JSX.Element {
  const {
    fields,
    table,
    filterOpen,
    onFilterOpenChange,
    mobilePageScroll,
    folders,
  } = useListShellContext('ListShellBody')
  const trashed = useTrashedView()

  // Below `md` (with `mobilePageScroll`) the grid is no longer a scroll box:
  // it grows with the cards and the page is what scrolls.
  const mobileFlow = mobilePageScroll && 'max-md:flex-none'

  return (
    <div
      data-slot="list-shell-body"
      className={cn('flex-1 flex flex-row min-h-0', mobileFlow, className)}
      {...props}
    >
      {(fields.length > 0 || Boolean(folders)) && (
        <FilterSidebar
          fields={fields}
          open={filterOpen}
          onOpenChange={onFilterOpenChange}
          table={table}
          folders={folders}
        />
      )}
      {/* The wrapper is unconditional on purpose. Mounting it only when there is
          a layer would change the position of `PageShellContent` in the tree as
          soon as a drag started, and React would remount the whole grid, losing
          scroll and virtualization mid-gesture. It is `flex-1` in a flex row,
          exactly what `PageShellContent` was, so the layout does not change for
          whoever does not use `overlay`. */}
      <div
        {...contentProps}
        className={cn(
          // No `mobileFlow` here: the parent is a flex ROW, and `flex-none` on this
          // axis changes the width (the wrapper started measuring its content and
          // overflowed to the right on mobile), not the height.
          'relative flex min-h-0 min-w-0 flex-1 flex-col',
          contentProps?.className,
        )}
      >
        {/* In the trash (`?trashed=true`) the grid is the same as the list: without
            the notice, only the pressed trash button said where you were. */}
        {trashed && (
          <Alert
            variant="warning"
            data-testid="list-shell-trash-notice"
            className="m-2 mb-0 w-auto"
          >
            <TrashIcon />
            <AlertTitle>{m.kit_list_shell_body_viewing_trash()}</AlertTitle>
            <AlertDescription>
              {m.kit_list_shell_body_items_here_do_not_show()}
            </AlertDescription>
          </Alert>
        )}
        <PageShellContent
          className={cn(
            mobilePageScroll && 'max-md:flex-none max-md:overflow-visible',
          )}
        >
          {children}
        </PageShellContent>
        {overlay}
      </div>
      {aside}
    </div>
  )
}
