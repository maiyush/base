import * as React from 'react'

import { cn } from '#/lib/cn'
import type { Merge } from '@lowcodejs/shared'

// casa: `legacyBorderClass`: a caller's `border-*` still draws a 1px border instead of the ring
/**
 * The outline is `ring-1 ring-foreground/10` (base-nova), not `border`. Whoever
 * already passed their own border through `className` stays the same, without
 * touching the caller:
 * - `border-0` (frameless cards of setup and authentication) removes the ring;
 * - any other `border-*` (color, `border-dashed`) becomes a 1px border again
 *   in that color, without the ring on top.
 *
 * Decided by the `className` tokens, not by an attribute selector in CSS:
 * `[class*=border-]` would match this component's own classes.
 */
function legacyBorderClass(className: string | undefined): string | undefined {
  const tokens = (className ?? '').split(/\s+/)
  if (tokens.includes('border-0')) return 'ring-0'
  if (tokens.some((token) => token.startsWith('border-'))) {
    return 'border ring-0'
  }
  return undefined
}

function Card({
  className,
  size = 'default',
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  React.ComponentProps<'div'>,
  { readonly size?: 'default' | 'sm' }
>): React.JSX.Element {
  return (
    <div
      data-slot="card"
      data-size={size}
      className={cn(
        // casa: keeps the bottom padding with a footer: the house CardFooter has no padding or background of its own
        'group/card bg-card text-card-foreground flex flex-col gap-(--card-spacing) overflow-hidden rounded-xl py-(--card-spacing) text-sm ring-1 ring-foreground/10 [--card-spacing:--spacing(4)] has-[>img:first-child]:pt-0 data-[size=sm]:[--card-spacing:--spacing(3)] *:[img:first-child]:rounded-t-xl *:[img:last-child]:rounded-b-xl',
        // casa: ring off when the caller passes a border (see `legacyBorderClass`)
        legacyBorderClass(className),
        className,
      )}
      {...props}
    />
  )
}

function CardHeader({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot="card-header"
      className={cn(
        'group/card-header @container/card-header grid auto-rows-min items-start gap-1 rounded-t-xl px-(--card-spacing) has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto] [.border-b]:pb-(--card-spacing)',
        className,
      )}
      {...props}
    />
  )
}

function CardTitle({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot="card-title"
      className={cn(
        'font-heading text-base leading-snug font-medium group-data-[size=sm]/card:text-sm',
        className,
      )}
      {...props}
    />
  )
}

function CardDescription({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot="card-description"
      className={cn('text-muted-foreground text-sm', className)}
      {...props}
    />
  )
}

function CardAction({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot="card-action"
      className={cn(
        'col-start-2 row-span-2 row-start-1 self-start justify-self-end',
        className,
      )}
      {...props}
    />
  )
}

function CardContent({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot="card-content"
      className={cn('px-(--card-spacing)', className)}
      {...props}
    />
  )
}

function CardFooter({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot="card-footer"
      // Without the base-nova background/border: the two footers here (grid and its
      // skeleton) draw their own.
      className={cn(
        // casa: footer without the base-nova background and border: the two footers here draw their own
        'flex items-center px-(--card-spacing) [.border-t]:pt-(--card-spacing)',
        className,
      )}
      {...props}
    />
  )
}

export {
  Card,
  CardHeader,
  CardFooter,
  CardTitle,
  CardAction,
  CardDescription,
  CardContent,
}
