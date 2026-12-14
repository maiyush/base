'use client'

import { Toggle as TogglePrimitive } from '@base-ui/react/toggle'
import { cva } from 'class-variance-authority'
import type { VariantProps } from 'class-variance-authority'

import { cn } from '#/lib/cn'
import { TOUCH_TARGET } from '#/lib/touch-target'
import type { Merge } from '@lowcodejs/shared'

// casa: hand-written before the registry was reachable; resync needs a browser check
// Hand-written in the base-nova style: the registry (ui.shadcn.com) is not
// reachable from here. Heights and radius match the `button` ones (h-8 rounded-lg).

const toggleVariants = cva(
  [
    // casa: invisible 44x44 touch area, the look stays (DECISIONS #47)
    TOUCH_TARGET,
    "group/toggle inline-flex items-center justify-center gap-1 rounded-lg text-sm font-medium whitespace-nowrap transition outline-none hover:bg-muted hover:text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 data-pressed:bg-muted data-pressed:text-foreground dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  ],
  {
    variants: {
      variant: {
        default: 'bg-transparent',
        outline:
          // casa: older outline variant and sizes (no `has-data-[icon]` padding); resync needs a browser check
          'border border-input bg-transparent hover:bg-muted dark:not-data-pressed:bg-input/30',
      },
      size: {
        default: 'h-8 min-w-8 px-2',
        sm: 'h-7 min-w-7 rounded-[min(var(--radius-md),12px)] px-1.5 text-[0.8rem]',
        lg: 'h-9 min-w-9 px-2.5',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

function Toggle({
  className,
  variant = 'default',
  size = 'default',
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  TogglePrimitive.Props,
  VariantProps<typeof toggleVariants>
>): React.JSX.Element {
  return (
    <TogglePrimitive
      data-slot="toggle"
      className={cn(toggleVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Toggle, toggleVariants }
