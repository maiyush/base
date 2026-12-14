import {
  MagnifyingGlassIcon,
  ShieldWarningIcon,
  TrayIcon,
} from '@phosphor-icons/react'
import type { Icon } from '@phosphor-icons/react'
import type * as React from 'react'

import { Button } from '#/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#/components/ui/empty'
import { cn } from '#/lib/cn'
import type { Merge } from '@lowcodejs/shared'

/**
 * Why the screen is empty. Each reason asks for a different way out: the first
 * use offers to create, a search with no match offers to clear the filters, a
 * restriction says how to get access.
 */
export type EmptyStateReason = 'first-use' | 'no-match' | 'restricted'

const REASON_ICONS = {
  'first-use': TrayIcon,
  'no-match': MagnifyingGlassIcon,
  restricted: ShieldWarningIcon,
} as const satisfies Record<EmptyStateReason, Icon>

type EmptyStateProps = Merge<
  React.ComponentProps<'div'>,
  {
    readonly reason?: EmptyStateReason
    /** Replaces the reason's default icon. */
    readonly icon?: Icon
  }
>

/**
 * The empty state of a screen, over `ui/empty`: icon by reason, then the
 * title, description and action given as children.
 */
export function EmptyState({
  reason = 'first-use',
  icon,
  className,
  children,
  ...props
}: EmptyStateProps): React.JSX.Element {
  const IconComponent = icon ?? REASON_ICONS[reason]

  return (
    <Empty
      data-slot="empty-state"
      data-reason={reason}
      className={cn('gap-4 p-6 md:p-8', className)}
      {...props}
    >
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <IconComponent aria-hidden="true" />
        </EmptyMedia>
        {children}
      </EmptyHeader>
    </Empty>
  )
}

export function EmptyStateTitle({
  className,
  ...props
}: React.ComponentProps<typeof EmptyTitle>): React.JSX.Element {
  return (
    <EmptyTitle
      className={cn('text-base', className)}
      {...props}
    />
  )
}

export function EmptyStateDescription(
  props: React.ComponentProps<typeof EmptyDescription>,
): React.JSX.Element {
  return <EmptyDescription {...props} />
}

/** The way out of the empty state; several actions sit side by side. */
export function EmptyStateActions({
  className,
  ...props
}: React.ComponentProps<typeof EmptyContent>): React.JSX.Element {
  return (
    <EmptyContent
      className={cn('mt-2 flex-row flex-wrap justify-center gap-2', className)}
      {...props}
    />
  )
}

/** One action button; `render` turns it into a link. */
export function EmptyStateAction({
  size = 'sm',
  ...props
}: React.ComponentProps<typeof Button>): React.JSX.Element {
  return (
    <Button
      size={size}
      {...props}
    />
  )
}
