import { ArrowLeftIcon } from '@phosphor-icons/react'

import { Button } from '#/components/ui/button'
import { cn } from '#/lib/cn'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

type PageShellProps = Merge<
  React.ComponentProps<'div'>,
  {
    readonly children: React.ReactNode
  }
>

export function PageShell({
  children,
  className,
  ...props
}: PageShellProps): React.JSX.Element {
  return (
    <div
      data-slot="page-shell"
      className={cn('flex flex-col h-full overflow-hidden', className)}
      {...props}
    >
      {children}
    </div>
  )
}

type PageShellHeaderProps = Merge<
  React.ComponentProps<'div'>,
  {
    readonly children: React.ReactNode
    readonly borderBottom?: boolean
  }
>

export function PageShellHeader({
  children,
  className,
  borderBottom = true,
  ...props
}: PageShellHeaderProps): React.JSX.Element {
  return (
    <div
      data-slot="page-shell-header"
      className={cn(
        'shrink-0 p-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-1',
        borderBottom && 'border-b',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  )
}

type PageShellContentProps = Merge<
  React.ComponentProps<'div'>,
  {
    readonly children: React.ReactNode
  }
>

export function PageShellContent({
  children,
  className,
  ...props
}: PageShellContentProps): React.JSX.Element {
  return (
    <div
      data-slot="page-shell-content"
      className={cn(
        'flex-1 flex flex-col min-h-0 overflow-auto relative',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  )
}

type PageShellFooterProps = Merge<
  React.ComponentProps<'div'>,
  {
    readonly children?: React.ReactNode
  }
>

export function PageShellFooter({
  children,
  className,
  ...props
}: PageShellFooterProps): React.JSX.Element {
  return (
    <div
      data-slot="page-shell-footer"
      className={cn('shrink-0 border-t p-2', className)}
      {...props}
    >
      {children}
    </div>
  )
}

export type PageHeaderProps = React.ComponentProps<'div'>

/**
 * The page identification block: the back arrow, when present, and the
 * title.
 *
 * The right-side actions do **not** go here: they are siblings of this block
 * inside `PageShellHeader`, which is what pushes them to the other end.
 */
export function PageHeader({
  children,
  className,
  ...props
}: PageHeaderProps): React.JSX.Element {
  return (
    <div
      data-slot="page-header"
      className={cn('inline-flex items-center gap-2', className)}
      {...props}
    >
      {children}
    </div>
  )
}

export type PageHeaderBackProps = React.ComponentProps<typeof Button>

export function PageHeaderBack({
  children,
  ...props
}: PageHeaderBackProps): React.JSX.Element {
  return (
    <Button
      data-slot="page-header-back"
      variant="ghost"
      size="icon-sm"
      aria-label={m.common_back()}
      {...props}
    >
      {children ?? <ArrowLeftIcon />}
    </Button>
  )
}

export type PageHeaderTitleProps = React.ComponentProps<'h1'>

export function PageHeaderTitle({
  children,
  className,
  ...props
}: PageHeaderTitleProps): React.JSX.Element {
  return (
    <h1
      data-slot="page-header-title"
      className={cn('text-xl font-medium', className)}
      {...props}
    >
      {children}
    </h1>
  )
}
