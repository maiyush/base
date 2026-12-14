import type * as React from 'react'

import { cn } from '#/lib/cn'
import { formatDate, formatDateShort } from '#/lib/i18n'
import type { Merge } from '@lowcodejs/shared'

export type DataTableTextProps = Merge<
  React.ComponentProps<'span'>,
  {
    /** The full text, for the `title` when the cell truncates. */
    readonly text?: string | null
  }
>

/**
 * Cell text that truncates with an ellipsis and shows the full value in the
 * `title`. The grid cell is `overflow-hidden`: without `truncate` the text
 * hit the border and was cut off abruptly, with no "…".
 */
export function DataTableText({
  text,
  children,
  className,
  ...props
}: DataTableTextProps): React.JSX.Element {
  return (
    <span
      data-slot="data-table-text"
      title={text ?? undefined}
      className={cn('block min-w-0 truncate', className)}
      {...props}
    >
      {children ?? text ?? '-'}
    </span>
  )
}

type DataTableDateProps = {
  /** The ISO 8601 instant the API returns. */
  readonly value: string | null | undefined
  readonly className?: string
}

/** Cell date: short in the grid (`dd/MM/yy HH:mm`), full in the `title`. */
export function DataTableDate({
  value,
  className,
}: DataTableDateProps): React.JSX.Element {
  if (!value) {
    return (
      <span className={cn('text-sm text-muted-foreground', className)}>-</span>
    )
  }

  return (
    <time
      data-slot="data-table-date"
      dateTime={value}
      title={formatDate(value)}
      className={cn(
        'block truncate text-sm text-muted-foreground tabular-nums',
        className,
      )}
    >
      {formatDateShort(value)}
    </time>
  )
}
