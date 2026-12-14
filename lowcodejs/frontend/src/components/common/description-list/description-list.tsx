import type { Icon } from '@phosphor-icons/react'
import type React from 'react'

import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import { cn } from '#/lib/cn'
import type { Merge } from '@lowcodejs/shared'

export type DescriptionListProps = React.ComponentProps<'dl'>

/** The `<dl>` of the detail screens: a grid of label/value pairs. */
export function DescriptionList({
  className,
  ...props
}: DescriptionListProps): React.JSX.Element {
  return (
    <dl
      data-slot="description-list"
      className={cn('grid gap-4', className)}
      {...props}
    />
  )
}

export type DescriptionItemProps = Merge<
  React.ComponentProps<'div'>,
  {
    readonly label: React.ReactNode
    readonly children: React.ReactNode
  }
>

/**
 * A label/value pair. The `<div>` around `<dt>` + `<dd>` is valid inside
 * `<dl>` (HTML living standard) and is what lets the grid arrange the pairs.
 */
export function DescriptionItem({
  label,
  children,
  className,
  ...props
}: DescriptionItemProps): React.JSX.Element {
  return (
    <div
      data-slot="description-item"
      className={cn('flex min-w-0 flex-col gap-1', className)}
      {...props}
    >
      <dt className="text-sm font-medium">{label}</dt>
      <dd className="text-sm break-words">{children}</dd>
    </div>
  )
}

/**
 * The card of a detail screen section: title with its icon and the content
 * (usually a `DescriptionList`). It was the same block on the group, menu,
 * user and profile screens. The icon goes bare, in the muted color: the tinted
 * square around it was decoration (`_standards/frontend.md` §10.8).
 */
export function DescriptionCard({
  icon: SectionIcon,
  title,
  contentClassName,
  children,
}: {
  readonly icon: Icon
  readonly title: React.ReactNode
  readonly contentClassName?: string
  readonly children: React.ReactNode
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <SectionIcon className="size-4 shrink-0 text-muted-foreground" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className={contentClassName}>{children}</CardContent>
    </Card>
  )
}
