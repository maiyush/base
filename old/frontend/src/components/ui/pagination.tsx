import {
  CaretLeftIcon,
  CaretRightIcon,
  // casa: older registry ellipsis icon; resync needs a browser check
  DotsThreeOutlineIcon,
} from '@phosphor-icons/react'
import * as React from 'react'

import { Button } from '#/components/ui/button'
import { cn } from '#/lib/cn'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

function Pagination({
  className,
  ...props
}: React.ComponentProps<'nav'>): React.JSX.Element {
  return (
    <nav
      role="navigation"
      // casa: translated label (`m.*()`)
      aria-label={m.kit_pagination_pagination()}
      data-slot="pagination"
      className={cn('mx-auto flex w-full justify-center', className)}
      {...props}
    />
  )
}

function PaginationContent({
  className,
  ...props
}: React.ComponentProps<'ul'>): React.JSX.Element {
  return (
    <ul
      data-slot="pagination-content"
      // casa: older registry content gap (`gap-1`); resync needs a browser check
      className={cn('flex flex-row items-center gap-1', className)}
      {...props}
    />
  )
}

function PaginationItem({
  ...props
}: React.ComponentProps<'li'>): React.JSX.Element {
  return (
    <li
      data-slot="pagination-item"
      {...props}
    />
  )
}

// casa: Merge instead of & for the props (typescript.md rule)
type PaginationLinkProps = Merge<
  React.ComponentProps<'a'>,
  Merge<
    Pick<React.ComponentProps<typeof Button>, 'size'>,
    { readonly isActive?: boolean }
  >
>

// casa: `role={undefined}` keeps the `a` a link for screen readers
// shadcn base pattern: `Button` draws the `<a>` through the `render` prop, with
// `nativeButton={false}` (no `type="button"`). Base UI still puts
// `role="button"` on the non-native element; `role={undefined}` on the `<a>`
// undoes it, and the link stays a link for the screen reader.
function PaginationLink({
  className,
  isActive,
  size = 'icon',
  ...props
}: PaginationLinkProps): React.JSX.Element {
  // casa: no ternary (typescript.md §13)
  let variant: 'outline' | 'ghost' = 'ghost'
  if (isActive) variant = 'outline'
  let ariaCurrent: 'page' | undefined
  if (isActive) ariaCurrent = 'page'
  return (
    <Button
      variant={variant}
      size={size}
      className={className}
      nativeButton={false}
      render={
        // eslint-disable-next-line jsx-a11y/anchor-has-content -- the slot element: href and text arrive through the merged props
        <a
          role={undefined}
          aria-current={ariaCurrent}
          data-slot="pagination-link"
          data-active={isActive}
          {...props}
        />
      }
    />
  )
}

function PaginationPrevious({
  className,
  // casa: translated label (`m.*()`)
  text = m.kit_pagination_previous(),
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  React.ComponentProps<typeof PaginationLink>,
  { readonly text?: string }
>): React.JSX.Element {
  return (
    <PaginationLink
      // casa: translated label (`m.*()`)
      aria-label={m.kit_pagination_go_previous_page()}
      size="default"
      // casa: older registry padding and icon without `data-icon`; resync needs a browser check
      className={cn('gap-1 px-2.5 sm:pl-2.5', className)}
      {...props}
    >
      <CaretLeftIcon />
      <span className="hidden sm:block">{text}</span>
    </PaginationLink>
  )
}

function PaginationNext({
  className,
  // casa: translated label (`m.*()`)
  text = m.kit_pagination_next(),
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  React.ComponentProps<typeof PaginationLink>,
  { readonly text?: string }
>): React.JSX.Element {
  return (
    <PaginationLink
      // casa: translated label (`m.*()`)
      aria-label={m.kit_pagination_go_next_page()}
      size="default"
      // casa: older registry padding and icon without `data-icon`; resync needs a browser check
      className={cn('gap-1 px-2.5 sm:pr-2.5', className)}
      {...props}
    >
      <span className="hidden sm:block">{text}</span>
      <CaretRightIcon />
    </PaginationLink>
  )
}

function PaginationEllipsis({
  className,
  ...props
}: React.ComponentProps<'span'>): React.JSX.Element {
  return (
    <span
      aria-hidden
      data-slot="pagination-ellipsis"
      // casa: older registry ellipsis classes; resync needs a browser check
      className={cn('flex size-8 items-center justify-center', className)}
      {...props}
    >
      <DotsThreeOutlineIcon className="size-4" />
      {/* casa: translated label (`m.*()`) */}
      <span className="sr-only">{m.kit_pagination_more_pages()}</span>
    </span>
  )
}

export {
  Pagination,
  PaginationContent,
  PaginationLink,
  PaginationItem,
  PaginationPrevious,
  PaginationNext,
  PaginationEllipsis,
}
