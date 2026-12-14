import { cva } from 'class-variance-authority'
import type { VariantProps } from 'class-variance-authority'
import * as React from 'react'

// casa: Merge instead of & for the props (typescript.md rule)
import { cn } from '#/lib/cn'
import type { Merge } from '@lowcodejs/shared'

const alertVariants = cva(
  // casa: older registry base classes (`px-4 py-3`, icon column); resync needs a browser check
  'group/alert relative w-full rounded-lg border px-4 py-3 text-sm grid has-[>svg]:grid-cols-[calc(var(--spacing)*4)_1fr] grid-cols-[0_1fr] has-[>svg]:gap-x-3 gap-y-0.5 items-start has-data-[slot=alert-action]:pr-18 [&>svg]:size-4 [&>svg]:translate-y-0.5 [&>svg]:text-current',
  {
    variants: {
      variant: {
        default: 'bg-card text-card-foreground',
        destructive:
          'text-destructive bg-card [&>svg]:text-current *:data-[slot=alert-description]:text-destructive/90',
        // casa: success, warning and info variants for status alerts
        success:
          'border-success/40 bg-success/5 text-success [&>svg]:text-current *:data-[slot=alert-description]:text-success/90',
        warning:
          'border-warning/50 bg-warning/10 text-warning-text [&>svg]:text-current *:data-[slot=alert-description]:text-warning-text/90',
        info: 'border-info/40 bg-info/5 text-info [&>svg]:text-current *:data-[slot=alert-description]:text-info/90',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
)

function Alert({
  className,
  variant,
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  React.ComponentProps<'div'>,
  VariantProps<typeof alertVariants>
>): React.JSX.Element {
  return (
    <div
      data-slot="alert"
      role="alert"
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  )
}

function AlertTitle({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot="alert-title"
      className={cn(
        // casa: older registry title classes; resync needs a browser check
        'col-start-2 line-clamp-1 min-h-4 font-medium tracking-tight',
        className,
      )}
      {...props}
    />
  )
}

function AlertDescription({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot="alert-description"
      className={cn(
        // casa: older registry description classes; resync needs a browser check
        'text-muted-foreground col-start-2 grid justify-items-start gap-1 text-sm [&_p]:leading-relaxed',
        className,
      )}
      {...props}
    />
  )
}

function AlertAction({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot="alert-action"
      className={cn('absolute top-2 right-2', className)}
      {...props}
    />
  )
}

export { Alert, AlertTitle, AlertDescription, AlertAction }
